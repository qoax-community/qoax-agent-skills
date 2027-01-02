#!/usr/bin/env node
// Make and revoke the installation tokens of the skills bot App. The publish
// job makes one token for each consumer, for that one repository, with only
// the permissions of the step: read for a dry run, write for a real run.
//
// Usage:
//   node app-token.mjs app
//     Prints the slug of the App.
//   node app-token.mjs token --owner OWNER [--repo NAME] PERMISSION=LEVEL...
//     Prints an installation token of the installation on OWNER. With --repo,
//     the token can reach only OWNER/NAME. Without it, give only
//     metadata=read: such a token can list the repositories of the
//     installation and read nothing else. The script checks that GitHub gave
//     exactly the repository and the permissions that it asked for.
//   node app-token.mjs revoke
//     Revokes the installation token in GH_TOKEN.
// Environment:
//   SKILLS_BOT_CLIENT_ID     Client ID of the App (app and token)
//   SKILLS_BOT_PRIVATE_KEY   Private key of the App, PEM (app and token)
//   GITHUB_API_URL           API root (default https://api.github.com)
// Exit status: 0 when done, 1 on an error, 2 on bad usage.

import { createSign } from "node:crypto";

const api = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
const [command, ...rest] = process.argv.slice(2);

function die(message, status = 1) {
  console.error(`app-token: ${message}`);
  process.exit(status);
}

function jwt() {
  const clientId = process.env.SKILLS_BOT_CLIENT_ID;
  const key = process.env.SKILLS_BOT_PRIVATE_KEY;
  if (!clientId || !key) die("set SKILLS_BOT_CLIENT_ID and SKILLS_BOT_PRIVATE_KEY", 2);
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iat: now - 60, exp: now + 540, iss: clientId })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(key, "base64url");
  return `${body}.${signature}`;
}

async function call(method, path, auth, body) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${auth}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "skills-bot",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) die(`${method} ${path.replace(/\?.*/, "")}: HTTP ${response.status}`);
  return text ? JSON.parse(text) : null;
}

try {
  if (command === "app") {
    if (rest.length) die("app takes no arguments", 2);
    const app = await call("GET", "/app", jwt());
    if (!/^[a-z0-9-]+$/.test(app?.slug ?? "")) die("GitHub gave no App slug");
    console.log(app.slug);
  } else if (command === "token") {
    let owner = null;
    let repo = null;
    const permissions = {};
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--owner") owner = rest[++i];
      else if (rest[i] === "--repo") repo = rest[++i];
      else if (/^[a-z_]+=(read|write)$/.test(rest[i])) {
        const [name, level] = rest[i].split("=");
        permissions[name] = level;
      } else die(`unknown argument: ${rest[i]}`, 2);
    }
    if (!/^[A-Za-z0-9-]+$/.test(owner ?? "") || (repo !== null && !/^[A-Za-z0-9_.-]+$/.test(repo))) {
      die("give --owner OWNER and maybe --repo NAME", 2);
    }
    if (Object.keys(permissions).length === 0) die("give at least one PERMISSION=LEVEL", 2);
    if (repo === null && JSON.stringify(permissions) !== '{"metadata":"read"}') {
      die("a token for all repositories of an installation may have only metadata=read", 2);
    }
    const auth = jwt();
    let installation = null;
    for (let page = 1; !installation; page++) {
      const list = await call("GET", `/app/installations?per_page=100&page=${page}`, auth);
      if (!Array.isArray(list) || list.length === 0) break;
      installation = list.find((i) => i.account?.login?.toLowerCase() === owner.toLowerCase()) ?? null;
    }
    if (!installation) die(`the App is not installed on ${owner}`);
    const body = { permissions, ...(repo !== null ? { repositories: [repo] } : {}) };
    const result = await call("POST", `/app/installations/${installation.id}/access_tokens`, auth, body);
    if (typeof result?.token !== "string" || !result.token) die("GitHub gave no token");
    const fail = async (message) => {
      await call("DELETE", "/installation/token", result.token).catch(() => {});
      die(message);
    };
    const got = result.permissions ?? {};
    for (const [name, level] of Object.entries(got)) {
      if (permissions[name] !== level && !(name === "metadata" && level === "read")) await fail(`the token has ${name}=${level}, which the script did not ask for`);
    }
    for (const [name, level] of Object.entries(permissions)) {
      if (got[name] !== level) await fail(`the token lacks ${name}=${level}`);
    }
    if (repo !== null) {
      const names = (result.repositories ?? []).map((r) => r.full_name?.toLowerCase());
      if (names.length !== 1 || names[0] !== `${owner}/${repo}`.toLowerCase()) await fail("the token is not for exactly the one repository");
    } else if (result.repository_selection !== "selected") {
      await fail("the installation can reach all repositories of the owner. Select the repositories.");
    }
    console.log(result.token);
  } else if (command === "revoke") {
    if (!process.env.GH_TOKEN) die("set GH_TOKEN", 2);
    await call("DELETE", "/installation/token", process.env.GH_TOKEN);
  } else {
    die("give app, token or revoke", 2);
  }
} catch (error) {
  die(error.message);
}
