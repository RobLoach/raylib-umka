const test = require('node:test')
const assert = require('node:assert')
const { execFileSync } = require('node:child_process')
const generator = require('.')

test('every bound type maps to Umka', () => {
    const types = new Set()
    for (const func of generator.allFunctions) {
        if (!generator.functionBlackList.includes(func.name)) {
            types.add(func.returnType)
            generator.getUmkaParams(func).forEach(param => types.add(param.type))
        }
    }
    for (const struct of generator.allStructs) {
        if (!generator.structureBlackList.includes(struct.name)) {
            struct.fields.forEach(field => types.add(field.type))
        }
    }
    for (const callback of generator.allCallbacks) {
        if (!generator.callbacksBlacklist.includes(callback.name)) {
            types.add(callback.returnType)
            callback.params.forEach(param => types.add(param.type))
        }
    }
    for (const type of types) {
        assert.doesNotThrow(() => generator.raylibTypeToUmka(type), `${type} does not map to Umka`)
    }
})

test('unknown types throw', () => {
    assert.throws(() => generator.raylibTypeToUmka('UnknownType'))
})

test('output is deterministic', () => {
    const generate = () => execFileSync(process.execPath, ['-e', 'process.stdout.write(require(".").code)'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    assert.strictEqual(generate(), generator.code)
    assert.strictEqual(generate(), generator.code)
})
