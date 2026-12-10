const test = require('node:test')
const assert = require('node:assert')
const { execFileSync } = require('node:child_process')
const generator = require('.')

test('every bound type maps to Umka', () => {
    for (const module of generator.modules) {
        const types = new Set()
        for (const func of module.functions) {
            if (!generator.functionBlackList.includes(func.name)) {
                types.add(func.returnType)
                generator.getUmkaParams(func).forEach(param => types.add(param.type))
            }
        }
        for (const struct of module.structs) {
            if (!generator.structureBlackList.includes(struct.name)) {
                struct.fields.forEach(field => types.add(field.type))
            }
        }
        for (const callback of module.callbacks) {
            if (!generator.callbacksBlacklist.includes(callback.name)) {
                types.add(callback.returnType)
                callback.params.forEach(param => types.add(param.type))
            }
        }
        for (const type of types) {
            assert.doesNotThrow(() => generator.raylibTypeToUmka(type, module.name), `${type} does not map to Umka in ${module.name}`)
        }
    }
})

test('modules do not redeclare items', () => {
    for (const key of ['functions', 'structs', 'aliases', 'enums', 'defines']) {
        const names = generator.modules.flatMap(module => module[key].map(item => item.name))
        assert.strictEqual(new Set(names).size, names.length, `duplicate ${key}`)
    }
})

test('rcamera binds into the raylib module', () => {
    const raylib = generator.modules.find(module => module.name == 'raylib')
    assert.ok(raylib.functions.some(func => func.name == 'GetCameraForward'))
    assert.strictEqual(generator.raylibTypeToUmka('Camera *'), '^Camera3D')
    assert.match(generator.code, /"fn GetCameraForward\*\(camera: \^Camera3D\): Vector3\\n"/)
})

test('reasings binds into its own module', () => {
    const reasings = generator.modules.find(module => module.name == 'reasings')
    assert.strictEqual(reasings.functions.length, 28)
    assert.match(generator.code, /"fn EaseQuadIn\*\(t: real32, b: real32, c: real32, d: real32\): real32\\n"/)
    assert.match(generator.code, /umkaAddModule\(umka, "reasings\.um", moduleCode\)/)
    assert.match(generator.code, /#if defined\(RAYLIB_UMKA_REASINGS\)/)
})

test('unknown types throw', () => {
    assert.throws(() => generator.raylibTypeToUmka('UnknownType'))
})

test('output is deterministic', () => {
    const generate = () => execFileSync(process.execPath, ['-e', 'process.stdout.write(require(".").code)'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    assert.strictEqual(generate(), generator.code)
    assert.strictEqual(generate(), generator.code)
})
