import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { manifest, packageName } from "../../src/manifest.ts"

const { plugin } = manifest
const raw = JSON.parse(readFileSync(new URL("../../presentation.v1.json", import.meta.url), "utf8"))
test("the local plugin has no connection prompt or account requirement", () => {
  assert.equal(raw.schemaVersion, 1)
  assert.deepEqual(raw.provider, { id: plugin.name, label: plugin.title })
  assert.equal("connection" in raw, false)
  assert.equal("accounts" in manifest, false)
})

test("each artwork entry names the matching package export and actual image dimensions", () => {
  const expected = plugin.icons.map(({ src, type }, iconIndex) => {
    const asset = { iconIndex, purpose: "plugin", background: "either" }
    const filename = src.slice("assets/".length)
    const url = new URL(import.meta.resolve(`${packageName}/${filename}`))
    assert.equal(url.href, new URL(`../../${src}`, import.meta.url).href)
    const bytes = readFileSync(url)
    if (type === "image/svg+xml") {
      assert.equal(filename, "icon.svg")
      assert.ok(bytes.toString("utf8").includes(`aria-label="${plugin.title} plugin icon"`))
      return asset
    }
    assert.equal(type, "image/png")
    assert.equal(bytes.subarray(0, 16).toString("hex"), "89504e470d0a1a0a0000000d49484452")
    const size = bytes.readUInt32BE(16)
    assert.equal(bytes.readUInt32BE(20), size)
    assert.equal(filename, `icon-${size}.png`)
    return { ...asset, size }
  })
  assert.deepEqual(raw.artwork, expected)
})
