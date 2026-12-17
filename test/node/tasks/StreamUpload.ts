/**
 * -------------------------------------------------------------------------------------------
 * Copyright (c) Microsoft Corporation.  All Rights Reserved.  Licensed under the MIT License.
 * See License in the project root for license information.
 * -------------------------------------------------------------------------------------------
 */

import "isomorphic-fetch";

import { assert } from "chai";
import * as fs from "fs";

import { GraphClientError } from "../../../src/GraphClientError";
import { StreamUpload } from "../../../src/tasks/FileUploadTask/FileObjectClasses/StreamUpload";

const fileName = "sample_image.jpg";
const filePath = `./test/sample_files/${fileName}`;
const stats = fs.statSync(`./test/sample_files/${fileName}`);
const totalsize = stats.size;

describe("StreamUpload", () => {
	it("Stream size smaller than upload range size", async () => {
		const readStream = fs.createReadStream(`./test/sample_files/${fileName}`, { highWaterMark: 8 });

		const sliceSize = 200;

		const upload = new StreamUpload(readStream, fileName, totalsize);

		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		assert.isDefined(slice);
		assert.equal(sliceSize, (slice as Buffer).length);
	});

	it("Stream size greater than upload range size", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: 200 });
		const sliceSize = 100;

		const upload = new StreamUpload(readStream, fileName, totalsize);

		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		assert.isDefined(slice);
		assert.equal(sliceSize, (slice as Buffer).length);
	});

	it("Stream size with complete file and greater than upload range size", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: totalsize });
		const sliceSize = 100;

		const upload = new StreamUpload(readStream, fileName, totalsize);

		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		assert.isDefined(slice);
		assert.equal(sliceSize, (slice as Buffer).length);
	});
});

describe("Stream upload resume", () => {
	it("New range is equal to previous upload range", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: totalsize });
		const sliceSize = 20;

		const upload = new StreamUpload(readStream, fileName, totalsize);

		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		const retrySlice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		assert.isDefined(slice);
		assert.isDefined(retrySlice);
		assert.equal(Buffer.compare(slice as Buffer, retrySlice as Buffer), 0);
	});

	it("New Range.Minimum greater than previous Range.Minimum and new Range.Maximum is equal previous Range.Maximum", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: totalsize });
		const sliceSize = 20;

		const upload = new StreamUpload(readStream, fileName, totalsize);
		const retryRangeMin = 15;
		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		const retrySlice = await upload.sliceFile({ minValue: 15, maxValue: sliceSize - 1 });
		assert.isDefined(slice);
		assert.isDefined(retrySlice);
		assert.equal(sliceSize, (slice as Buffer).length);
		assert.equal(Buffer.compare(slice.slice(retryRangeMin, sliceSize) as Buffer, retrySlice as Buffer), 0);
	});

	it("New Range.Minimum greater than previous Range.Minimum and new Range.Maximum is greater than previous Range.Maximum", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: totalsize });
		const sliceSize = 20;
		const retryRangeMin = 15;
		const retryRangeMax = 21;
		const upload = new StreamUpload(readStream, fileName, totalsize);

		const slice = await upload.sliceFile({ minValue: 0, maxValue: sliceSize - 1 });
		const retrySlice = (await upload.sliceFile({ minValue: retryRangeMin, maxValue: retryRangeMax })) as Buffer;
		assert.isDefined(slice);
		assert.isDefined(retrySlice);
		assert.equal(retrySlice.length, retryRangeMax - retryRangeMin + 1);
		assert.equal(Buffer.compare(slice.slice(retryRangeMin, sliceSize) as Buffer, retrySlice.slice(0, sliceSize - retryRangeMin)), 0);
	});
});

describe("Stream upload listeners", () => {
	const sliceAll = async (upload: StreamUpload, sliceSize: number, afterEachSlice: () => Promise<void> | void) => {
		const slices: Buffer[] = [];
		for (let minValue = 0; minValue < totalsize; minValue += sliceSize) {
			const maxValue = Math.min(minValue + sliceSize, totalsize) - 1;
			slices.push((await upload.sliceFile({ minValue, maxValue })) as Buffer);
			await afterEachSlice();
		}
		return Buffer.concat(slices);
	};

	it("Does not add stream listeners for each slice it reads", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: 8 });
		const upload = new StreamUpload(readStream, fileName, totalsize);
		const counts = new Set<string>();

		const content = await sliceAll(upload, 100, () => {
			counts.add(`${readStream.listenerCount("readable")}/${readStream.listenerCount("end")}`);
		});

		assert.equal(Buffer.compare(content, fs.readFileSync(filePath)), 0);
		assert.equal(counts.size, 1);
	});

	it("Reads slices that match the file when the stream also has a data listener", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: 1024 });
		let tappedBytes = 0;
		readStream.on("data", (chunk: Buffer) => {
			tappedBytes += chunk.length;
		});
		const upload = new StreamUpload(readStream, fileName, totalsize);

		// The pause between slices stands in for uploading each slice.
		const content = await sliceAll(upload, 64 * 1024, () => new Promise((resolve) => setTimeout(resolve, 1)));

		assert.equal(Buffer.compare(content, fs.readFileSync(filePath)), 0);
		assert.equal(tappedBytes, totalsize);
	});

	it("Rejects when the stream ends before the range is read", async () => {
		const readStream = fs.createReadStream(filePath, { highWaterMark: 8 });
		const upload = new StreamUpload(readStream, fileName, totalsize + 100);

		let error: unknown;
		try {
			await upload.sliceFile({ minValue: 0, maxValue: totalsize + 99 });
		} catch (e) {
			error = e;
		}

		assert.instanceOf(error, GraphClientError);
	});
});
