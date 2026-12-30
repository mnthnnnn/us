/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as calls from "../calls.js";
import type * as chat from "../chat.js";
import type * as crons from "../crons.js";
import type * as days from "../days.js";
import type * as diary from "../diary.js";
import type * as doodles from "../doodles.js";
import type * as exports from "../exports.js";
import type * as heartbeats from "../heartbeats.js";
import type * as http from "../http.js";
import type * as letters from "../letters.js";
import type * as lib_daysCounter from "../lib/daysCounter.js";
import type * as lib_ioBudget from "../lib/ioBudget.js";
import type * as lib_pdf from "../lib/pdf.js";
import type * as lib_r2 from "../lib/r2.js";
import type * as lib_security from "../lib/security.js";
import type * as lib_webcrypto from "../lib/webcrypto.js";
import type * as lib_zip from "../lib/zip.js";
import type * as media from "../media.js";
import type * as memories from "../memories.js";
import type * as notifications from "../notifications.js";
import type * as pins from "../pins.js";
import type * as spaces from "../spaces.js";
import type * as us from "../us.js";
import type * as users from "../users.js";
import type * as webPushAction from "../webPushAction.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  calls: typeof calls;
  chat: typeof chat;
  crons: typeof crons;
  days: typeof days;
  diary: typeof diary;
  doodles: typeof doodles;
  exports: typeof exports;
  heartbeats: typeof heartbeats;
  http: typeof http;
  letters: typeof letters;
  "lib/daysCounter": typeof lib_daysCounter;
  "lib/ioBudget": typeof lib_ioBudget;
  "lib/pdf": typeof lib_pdf;
  "lib/r2": typeof lib_r2;
  "lib/security": typeof lib_security;
  "lib/webcrypto": typeof lib_webcrypto;
  "lib/zip": typeof lib_zip;
  media: typeof media;
  memories: typeof memories;
  notifications: typeof notifications;
  pins: typeof pins;
  spaces: typeof spaces;
  us: typeof us;
  users: typeof users;
  webPushAction: typeof webPushAction;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
