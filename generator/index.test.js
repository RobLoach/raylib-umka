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

test('raygui refers to raylib types from its own module', () => {
    assert.strictEqual(generator.raylibTypeToUmka('Rectangle', 'raygui'), 'raylib::Rectangle')
    assert.strictEqual(generator.raylibTypeToUmka('Color *', 'raygui'), '^raylib::Color')
    assert.strictEqual(generator.raylibTypeToUmka('Texture2D', 'raygui'), 'raylib::Texture')
    assert.strictEqual(generator.raylibTypeToUmka('GuiStyleProp', 'raygui'), 'GuiStyleProp')
    assert.strictEqual(generator.raylibTypeToUmka('Rectangle'), 'Rectangle')
    assert.match(generator.code, /"import \\"raylib\.um\\"\\n"\n        \/\/ Structures\n        \/\* 0002 \*\/ "type \(\\n"\n        \/\* 0003 \*\/ "  \/\/ NOTE: Used when exporting style/)
    assert.match(generator.code, /umkaAddModule\(umka, "raygui\.um", moduleCode\)/)
})

test('raygui maps out-parameters, text lists and text buffers', () => {
    const declarations = {
        GuiSlider: 'fn GuiSlider*(bounds: raylib::Rectangle, textLeft: str, textRight: str, value: ^real32, minValue: real32, maxValue: real32): int32',
        GuiCheckBox: 'fn GuiCheckBox*(bounds: raylib::Rectangle, text: str, checked: ^bool): int32',
        GuiSpinner: 'fn GuiSpinner*(bounds: raylib::Rectangle, text: str, value: ^int32, minValue: int32, maxValue: int32, editMode: bool): int32',
        GuiColorPicker: 'fn GuiColorPicker*(bounds: raylib::Rectangle, text: str, color: ^raylib::Color): int32',
        GuiListViewEx: 'fn GuiListViewEx*(bounds: raylib::Rectangle, text: []str, scrollIndex: ^int32, active: ^int32, focus: ^int32): int32',
        GuiTabBarEx: 'fn GuiTabBarEx*(bounds: raylib::Rectangle, text: []str, hscroll: ^int32, active: ^int32, focus: ^int32): int32',
        GuiTextBox: 'fn GuiTextBox*(bounds: raylib::Rectangle, text: []char, editMode: bool): int32',
        GuiValueBoxFloat: 'fn GuiValueBoxFloat*(bounds: raylib::Rectangle, text: str, textValue: []char, value: ^real32, editMode: bool): int32',
        GuiLoadIcons: 'fn GuiLoadIcons*(fileName: str, loadIconsName: bool): []str',
        GuiLoadStyleFromMemory: 'fn GuiLoadStyleFromMemory*(fileData: []uint8)',
        TextJoin: 'fn TextJoin*(textList: []str, delimiter: str): str',
    }
    for (const [name, declaration] of Object.entries(declarations)) {
        assert.ok(generator.code.includes(`"${declaration}\\n"`), `${name}() declaration`)
    }
    assert.match(generator.code, /int textSize = umkaGetDynArrayLen\(textArray\);/)
    assert.match(generator.code, /text\[textSize - 1\] = '\\0';/)
})

test('reasings does not import raylib', () => {
    const start = generator.code.indexOf('static bool umkaAddReasings')
    const end = generator.code.indexOf('#endif // RAYLIB_UMKA_REASINGS')
    assert.ok(start > 0 && end > start)
    assert.ok(!generator.code.slice(start, end).includes('import'))
})

test('unknown types throw', () => {
    assert.throws(() => generator.raylibTypeToUmka('UnknownType'))
})

test('output is deterministic', () => {
    const generate = () => execFileSync(process.execPath, ['-e', 'process.stdout.write(require(".").code)'], { cwd: __dirname, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    assert.strictEqual(generate(), generator.code)
    assert.strictEqual(generate(), generator.code)
})
