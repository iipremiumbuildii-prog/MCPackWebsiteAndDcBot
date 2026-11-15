// Fake @minecraft/server-net that performs REAL HTTP (node:http / node:https), so the pack's
// signing is checked end to end by a real server using Node's own crypto. It keeps the engine's
// shapes (HttpRequest / HttpHeader / HttpResponse, header values as strings, status numbers) and
// can emulate the BDS-side refusals (URI allow list, TLS-only, body size limit) via `netControl`.
import nodeHttp from "node:http";
import nodeHttps from "node:https";

export const HttpRequestMethod = { Delete: "Delete", Get: "Get", Head: "Head", Patch: "Patch", Post: "Post", Put: "Put" };

class NetError extends Error {
    constructor(msg, extra = {}) {
        super(msg);
        Object.assign(this, extra);
    }
}
export class UriNotAllowedError extends NetError {}
export class TLSOnlyError extends NetError {}
export class MalformedUriError extends NetError {}
export class RequestBodyTooLargeError extends NetError {}
export class HttpRequestLimitExceededError extends NetError {}
export class InternalHttpRequestError extends NetError {}

export class HttpHeader {
    constructor(key, value) {
        this.key = key;
        this.value = value;
    }
}

export class HttpRequest {
    constructor(uri) {
        this.uri = uri;
        this.body = "";
        this.headers = [];
        this.method = HttpRequestMethod.Get;
        this.timeout = 5;
    }
    addHeader(key, value) {
        this.headers.push(new HttpHeader(key, value));
        return this;
    }
    setBody(body) {
        this.body = body;
        return this;
    }
    setHeaders(headers) {
        this.headers = headers;
        return this;
    }
    setMethod(method) {
        this.method = method;
        return this;
    }
    setTimeout(timeout) {
        this.timeout = timeout;
        return this;
    }
}

export class HttpResponse {
    constructor(request, status, body, headers) {
        this.request = request;
        this.status = status;
        this.body = body;
        this.headers = headers;
        Object.freeze(this);
    }
}

export const netControl = {
    allow: null, // null = every URI; else a list of allowed prefixes
    tlsOnly: false,
    maxBodyBytes: Infinity,
    maxInFlight: 5,
    networkErrorAs: "reject", // "reject" (InternalHttpRequestError) or "status0" (resolve status 0)
    requests: [],
    inFlight: 0,
    reset() {
        this.allow = null;
        this.tlsOnly = false;
        this.maxBodyBytes = Infinity;
        this.networkErrorAs = "reject";
        this.requests = [];
    },
};

function check(req) {
    if (!(req instanceof HttpRequest)) throw new TypeError("http.request needs an HttpRequest");
    if (!Object.values(HttpRequestMethod).includes(req.method)) throw new TypeError(`bad method ${req.method}`);
    if (typeof req.body !== "string") throw new TypeError("body must be a string in this fake");
    if (!Array.isArray(req.headers) || !req.headers.every((h) => h instanceof HttpHeader && typeof h.key === "string" && typeof h.value === "string")) {
        throw new TypeError("headers must be HttpHeader objects with string values");
    }
    if (typeof req.timeout !== "number" || !(req.timeout > 0)) throw new TypeError("timeout must be a positive number of seconds");
}

export const http = {
    cancelAll() {},
    get(uri) {
        return http.request(new HttpRequest(uri));
    },
    request(req) {
        check(req);
        let url;
        try {
            url = new URL(req.uri);
            if (!/^https?:$/.test(url.protocol)) throw new Error("scheme");
        } catch {
            return Promise.reject(new MalformedUriError(`malformed ${req.uri}`));
        }
        if (netControl.tlsOnly && url.protocol !== "https:") return Promise.reject(new TLSOnlyError("tls only", { uri: req.uri }));
        if (netControl.allow && !netControl.allow.some((p) => req.uri.startsWith(p))) return Promise.reject(new UriNotAllowedError("not allowed", { uri: req.uri }));
        const bytes = Buffer.byteLength(req.body, "utf8");
        if (bytes > netControl.maxBodyBytes) {
            return Promise.reject(new RequestBodyTooLargeError("too large", { maxBytes: netControl.maxBodyBytes, providedBytes: bytes }));
        }
        if (netControl.inFlight >= netControl.maxInFlight) {
            return Promise.reject(new HttpRequestLimitExceededError("limit", { inFlightRequests: netControl.inFlight, maxConcurrentRequests: netControl.maxInFlight }));
        }
        netControl.requests.push({ uri: req.uri, method: req.method, body: req.body, headers: req.headers.map((h) => [h.key, h.value]) });
        netControl.inFlight++;
        return new Promise((resolve, reject) => {
            let settled = false;
            const done = (fn, v) => {
                if (settled) return;
                settled = true;
                netControl.inFlight--;
                fn(v);
            };
            const lib = url.protocol === "https:" ? nodeHttps : nodeHttp;
            const headers = Object.fromEntries(req.headers.map((h) => [h.key, h.value]));
            headers["Content-Length"] = String(bytes);
            const r = lib.request(url, { method: req.method.toUpperCase(), headers, timeout: req.timeout * 1000 }, (res) => {
                const chunks = [];
                res.on("data", (c) => chunks.push(c));
                res.on("end", () => {
                    const hs = Object.entries(res.headers).map(([k, v]) => new HttpHeader(k, Array.isArray(v) ? v.join(", ") : String(v)));
                    done(resolve, new HttpResponse(req, res.statusCode ?? 0, Buffer.concat(chunks).toString("utf8"), hs));
                });
                res.on("error", (e) => done(reject, new InternalHttpRequestError(e.message, { errorCode: 1, errorMessage: e.message })));
            });
            r.on("timeout", () => r.destroy(new Error("request timed out")));
            r.on("error", (e) => {
                if (netControl.networkErrorAs === "status0") done(resolve, new HttpResponse(req, 0, "", []));
                else done(reject, new InternalHttpRequestError(e.message, { errorCode: 2, errorMessage: e.message }));
            });
            r.end(req.body);
        });
    },
};
