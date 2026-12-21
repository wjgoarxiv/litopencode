// A small icon-font archive with its own pins, for the tests that run the installer: the real archive is never fetched.
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { iconFontPins } from "../src/cli/icon-font.ts";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

function zip(entries) {
  const locals = [];
  const central = [];
  let at = 0;
  for (const { name, data } of entries) {
    const body = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(8, 10);
    head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(Buffer.byteLength(name), 28);
    head.writeUInt32LE(at, 42);
    locals.push(local, Buffer.from(name), body);
    central.push(head, Buffer.from(name));
    at += 30 + Buffer.byteLength(name) + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...locals, directory, end]);
}

const font = Buffer.from("font bytes ".repeat(40));
const licence = Buffer.from("licence text");
export const fixtureArchive = zip([{ name: "SymbolsNerdFontMono-Regular.ttf", data: font }, { name: "LICENSE", data: licence }]);
export const fixturePins = {
  ...iconFontPins,
  archiveSha256: sha(fixtureArchive),
  files: [
    { entry: "SymbolsNerdFontMono-Regular.ttf", name: "SymbolsNerdFontMono-Regular.ttf", sha256: sha(font) },
    { entry: "LICENSE", name: "SymbolsNerdFontMono-LICENSE.txt", sha256: sha(licence) }
  ]
};
