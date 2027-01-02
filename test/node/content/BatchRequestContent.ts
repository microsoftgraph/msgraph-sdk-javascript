/**
 * -------------------------------------------------------------------------------------------
 * Copyright (c) Microsoft Corporation.  All Rights Reserved.  Licensed under the MIT License.
 * See License in the project root for license information.
 * -------------------------------------------------------------------------------------------
 */

import "isomorphic-fetch";

import { assert } from "chai";
import * as fs from "fs";

import { BatchRequestContent } from "../../../src/content/BatchRequestContent";
import { GRAPH_BASE_URL } from "../../../src/Constants";

describe("BatchRequestContent.ts", () => {
	describe("getContent", () => {
		it("Should return image's base64 string", async () => {
			const fileName = "sample_image.jpg";
			const file = fs.readFileSync(`./test/sample_files/${fileName}`);
			const uploadOneDriveFile = {
				id: "1",
				request: new Request(`${GRAPH_BASE_URL}me/drive/root:/Documents/${fileName}:/content`, {
					method: "PUT",
					headers: {
						"Content-type": "image/jpg",
					},
					body: file,
				}),
			};
			const batchReq = new BatchRequestContent([uploadOneDriveFile]);
			const content = await batchReq.getContent();
			assert.equal(content.requests[0].body, file.toString("base64"));
		});

		it("Should not set a body for a POST request without a payload", async () => {
			const sendDraftRequest = {
				id: "1",
				request: new Request(`${GRAPH_BASE_URL}me/messages/messageId/send`, {
					method: "POST",
				}),
			};
			const batchReq = new BatchRequestContent([sendDraftRequest]);
			const content = await batchReq.getContent();
			assert.isUndefined(content.requests[0].body);
		});
	});
});
