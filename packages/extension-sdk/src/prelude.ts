/**
 * Runs inside the sandbox before the extension, and is all that the extension has besides JavaScript. What
 * connects it with the server is taken out of the global object before the extension starts.
 */
export const prelude = `(() => {
  const { __ask, __parse, __resolve, __log } = globalThis;
  for (const name of ["__ask", "__parse", "__resolve", "__log"]) delete globalThis[name];
  const { parse, stringify } = JSON;
  const text = String;

  globalThis.fetch = async (url, { method = "GET", headers = {}, body, auth } = {}) => {
    const names = {};
    for (const name of Object.keys(headers)) names[name.toLowerCase()] = text(headers[name]);
    const request = { url: text(url), method: text(method).toUpperCase(), headers: names };
    if (body !== undefined) request.body = text(body);
    if (auth && auth.user) request.auth = { user: text(auth.user), password: text(auth.password ?? "") };
    const answer = parse(await __ask(stringify(request)));
    return {
      status: answer.status,
      ok: answer.status >= 200 && answer.status < 300,
      url: answer.url,
      headers: answer.headers,
      text: async () => answer.body,
      json: async () => parse(answer.body),
    };
  };
  globalThis.parseHtml = (source) => parse(__parse(text(source), false));
  globalThis.parseXml = (source) => parse(__parse(text(source), true));
  globalThis.resolveUrl = (address, base) => __resolve(text(address), base === undefined ? "" : text(base));

  const isNode = (node) => typeof node === "object" && node !== null;
  globalThis.find = (node, name) => {
    const found = [];
    const pending = isNode(node) ? [...node.children].reverse() : [];
    while (pending.length > 0) {
      const next = pending.pop();
      if (!isNode(next)) continue;
      if (next.name === name) found.push(next);
      for (let index = next.children.length - 1; index >= 0; index--) pending.push(next.children[index]);
    }
    return found;
  };
  globalThis.textOf = (node) => {
    const parts = [];
    const pending = [node];
    while (pending.length > 0) {
      const next = pending.pop();
      if (typeof next === "string") parts.push(next);
      else if (isNode(next)) for (let i = next.children.length - 1; i >= 0; i--) pending.push(next.children[i]);
    }
    return parts.join("").replace(/\\s+/g, " ").trim();
  };
  const say = (...values) => __log(values.map((value) => (typeof value === "string" ? value : stringify(value))).join(" "));
  globalThis.console = { log: say, info: say, warn: say, error: say };

  return async (exported, name, given) => {
    if (name === "manifest") {
      const names = Object.keys(exported).filter((one) => typeof exported[one] === "function");
      return stringify({ manifest: exported.manifest, functions: names });
    }
    const what = exported[name];
    if (typeof what !== "function") throw new Error("There is no " + name);
    return stringify(await what(...parse(given))) ?? "null";
  };
})()`;
