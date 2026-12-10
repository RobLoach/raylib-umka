const raylib = require('@raylib/api')
const path = require('path')
const fs = require('fs')

// Where to write the file to.
const outputFile = path.join(__dirname, '..', 'include', 'raylib-umka.h')

/**
 * Translates raylib parameters into umka values.
 */
function buildParamType(func, param, key) {
    switch (param.type) {
        case 'float':
            return `umkaGetParam(params, ${key})->real32Val`
        case 'double':
            return `umkaGetParam(params, ${key})->realVal`
        case 'unsigned int':
        case 'char':
        case 'unsigned char':
        case 'unsigned long long':
        case 'unsigned long':
            return `umkaGetParam(params, ${key})->uintVal`
        case 'int':
        case 'long':
            return `umkaGetParam(params, ${key})->intVal`
        case 'bool':
            return `(bool)umkaGetParam(params, ${key})->intVal`
    }

    if (param.type.endsWith('*')) {
        return `(${param.type})umkaGetParam(params, ${key})->ptrVal`
    }

    throw new Error(`Unknown parameter type ${param.type} for ${param.name} in ${func.name}()`)
}

/**
 * Sees whether the given type is a reserved raylib type.
 *
 * TODO: Have getIsRaylibStruct be dynamic?
 */
function getIsRaylibStruct(type) {
    return [
        'rlRenderBatch',
        'Color',
        'Vector2',
        'Vector3',
        'const Vector3',
        'Vector4',
        'Quaternion',
        'Matrix',
        'Rectangle',
        'Texture2D',
        'TextureCubemap',
        'AutomationEventList',
        'AutomationEvent',
        'Image',
        'Texture',
        'RenderTexture',
        'RenderTexture2D',
        'NPatchInfo',
        'GlyphInfo',
        'Font',
        'Camera',
        'Camera3D',
        'Camera2D',
        'Mesh',
        'Shader',
        'MaterialMap',
        'Material',
        'Transform',
        'BoneInfo',
        'Model',
        'ModelAnimation',
        'Ray',
        'RayCollision',
        'BoundingBox',
        'Wave',
        'AudioStream',
        'Sound',
        'Music',
        'VrDeviceInfo',
        'VrStereoConfig',
        'FilePathList',
        'rAudioProcessor',
        'float3',
        'float16'
    ].includes(type)
}

/**
 * Functions returning allocated strings, mapped to how the C buffer is freed after copying it into Umka.
 */
const allocatedStringFunctions = {
    LoadFileText: 'UnloadFileText',
    LoadUTF8: 'UnloadUTF8',
    EncodeDataBase64: 'MemFree',
    TextReplaceAlloc: 'MemFree',
    TextReplaceBetweenAlloc: 'MemFree',
    TextInsertAlloc: 'MemFree',
}

/**
 * Functions returning C arrays, which are copied into Umka dynamic arrays.
 *
 * length: The C expression for the array length. When it names an `int *` parameter, that parameter is an out-parameter hidden from Umka.
 * free: How the C buffer is freed after copying it into Umka.
 * freeLength: Whether the free function also takes the array length.
 * data: The C expression for the array, when not the result itself.
 * elementType: The C type of the array elements, when not derived from the result type.
 */
const arrayFunctions = {
    LoadRandomSequence: { length: 'count', free: 'UnloadRandomSequence' },
    LoadFileData: { length: 'dataSize', free: 'UnloadFileData' },
    CompressData: { length: 'compDataSize', free: 'MemFree' },
    DecompressData: { length: 'dataSize', free: 'MemFree' },
    DecodeDataBase64: { length: 'outputSize', free: 'MemFree' },
    ComputeMD5: { length: '4' },
    ComputeSHA1: { length: '5' },
    ComputeSHA256: { length: '8' },
    LoadDirectoryFiles: { length: 'resultData.count', free: 'UnloadDirectoryFiles', data: 'resultData.paths', elementType: 'char *' },
    LoadDirectoryFilesEx: { length: 'resultData.count', free: 'UnloadDirectoryFiles', data: 'resultData.paths', elementType: 'char *' },
    LoadDroppedFiles: { length: 'resultData.count', free: 'UnloadDroppedFiles', data: 'resultData.paths', elementType: 'char *' },
    ExportImageToMemory: { length: 'fileSize', free: 'MemFree' },
    LoadImageColors: { length: 'image->width*image->height', free: 'UnloadImageColors' },
    LoadImagePalette: { length: 'colorCount', free: 'UnloadImagePalette' },
    LoadFontData: { length: 'glyphCount', free: 'MemFree' },
    LoadCodepoints: { length: 'count', free: 'UnloadCodepoints' },
    LoadTextLines: { length: 'count', free: 'UnloadTextLines', freeLength: true },
    TextSplit: { length: 'count' },
    LoadMaterials: { length: 'materialCount', free: 'MemFree' },
    LoadModelAnimations: { length: 'animCount', free: 'MemFree' },
    LoadWaveSamples: { length: 'wave->frameCount*wave->channels', free: 'UnloadWaveSamples' },
    rlReadScreenPixels: { length: 'width*height*4', free: 'MemFree' },
}

/**
 * Functions taking an Umka dynamic array as their first parameter, mapped to their length parameter hidden from Umka.
 */
const arrayParamFunctions = {
    UnloadFontData: 'glyphCount',
    UnloadModelAnimations: 'animCount',
    UnloadTextLines: 'lineCount',
}
for (let details of Object.values(arrayFunctions)) {
    if (details.free && details.free != 'MemFree' && !arrayParamFunctions[details.free]) {
        arrayParamFunctions[details.free] = null
    }
}

/**
 * Functions that do nothing in Umka, as their strings and arrays are owned by Umka.
 */
const noopFunctions = [
    'UnloadFileText',
    'UnloadUTF8',
    ...Object.values(arrayFunctions).map(details => details.free).filter(name => name && name != 'MemFree'),
]

/**
 * Retrieves the C element type of an array returning function.
 */
function getArrayElementType(func) {
    return arrayFunctions[func.name].elementType || func.returnType.replace(/ ?\*$/, '')
}

/**
 * Retrieves the C element type of the dynamic array parameter of a function from arrayParamFunctions.
 */
function getArrayParamElementType(func) {
    const loader = getAllFunctions().find(loader => arrayFunctions[loader.name] && arrayFunctions[loader.name].free == func.name)
    if (loader) {
        return getArrayElementType(loader)
    }
    return func.params[0].type.replace(/ ?\*$/, '')
}

/**
 * Whether or not the parameter is an out-parameter hidden from Umka.
 */
function getIsHiddenParam(func, param) {
    if (arrayFunctions[func.name]) {
        return param.type == 'int *' && param.name == arrayFunctions[func.name].length
    }
    return arrayParamFunctions[func.name] == param.name
}

/**
 * Retrieves the parameters of the function that are exposed to Umka.
 */
function getUmkaParams(func) {
    return (func.params || []).filter(param => !getIsHiddenParam(func, param))
}

/**
 * Handles how to format the umka return values from raylib numbers.
 */
function buildFunctionReturn(func) {
    switch (func.returnType) {
        case 'bool':
            return [`umkaGetResult(params, result)->intVal = (int)`, '']
        case 'int':
        case 'long':
            return [`umkaGetResult(params, result)->intVal = `, '']
        case 'unsigned int':
        case 'unsigned long long':
        case 'unsigned long':
            return [`umkaGetResult(params, result)->uintVal = `, '']
        case 'float':
        case 'double':
            return ['umkaGetResult(params, result)->realVal = ', '']
        case 'const char *':
            return ['Umka *umka = umkaGetInstance(result);\n    umkaGetResult(params, result)->ptrVal = umkaMakeStr(umka, ', ')']
        case 'char *':
            if (allocatedStringFunctions[func.name]) {
                return ['char *resultText = ', `;\n    Umka *umka = umkaGetInstance(result);\n    umkaGetResult(params, result)->ptrVal = umkaMakeStr(umka, resultText);\n    ${allocatedStringFunctions[func.name]}(resultText)`]
            }
            return ['Umka *umka = umkaGetInstance(result);\n    umkaGetResult(params, result)->ptrVal = umkaMakeStr(umka, ', ')']
        case 'void':
            return ['', '']
    }

    if (arrayFunctions[func.name]) {
        const elementType = getArrayElementType(func)
        const details = arrayFunctions[func.name]
        const data = details.data || 'resultData'
        let output = `;
    int resultLength = ${data} != NULL ? (${details.length}) : 0;
    Umka *umka = umkaGetInstance(result);
    UmkaDynArray(${elementType}) *resultArray = umkaGetResult(params, result)->ptrVal;
    umkaMakeDynArray(umka, resultArray, umkaGetResultType(params, result), resultLength);\n    `
        if (elementType == 'char *') {
            output += `for (int i = 0; i < resultLength; i++) resultArray->data[i] = umkaMakeStr(umka, ${data}[i])`
        }
        else {
            output += `if (resultLength > 0) memcpy(resultArray->data, ${data}, resultLength * sizeof(${elementType}))`
        }
        if (details.free) {
            output += `;\n    ${details.free}(resultData${details.freeLength ? ', resultLength' : ''})`
        }
        return [`${func.returnType} resultData = `, output]
    }

    if (func.returnType.endsWith('*')) {
        return ['umkaGetResult(params, result)->ptrVal = (void*)', '']
    }

    if (getIsRaylibStruct(func.returnType)) {
        return [`*(${func.returnType}*)umkaGetResult(params, result)->ptrVal = `, '']
    }

    throw new Error(`Unknown return type ${func.returnType} for ${func.name}()`)
}

/**
 * The blacklist of functions that will be ignored.
 */
const functionBlackList = [
    'TextFormat',
    'TextCopy',
    'TextAppend',
    'TraceLog',
    'SetTraceLogCallback',
    'SetLoadFileDataCallback',
    'SetSaveFileDataCallback',
    'SetLoadFileTextCallback',
    'SetSaveFileTextCallback',
    'SetAudioStreamCallback',
    'AttachAudioMixedProcessor',
    'DetachAudioMixedProcessor',
    'AttachAudioStreamProcessor',
    'DetachAudioStreamProcessor',
    'rlEnableStatePointer',
    'rlDisableStatePointer',
    'rlLoadRenderBatch',
    'rlUnloadRenderBatch',
    'rlDrawRenderBatch',
    'rlSetRenderBatchActive',
]

/**
 * Builds the umka function binding implementations.
 */
function getFunctionImplementations(functions) {
    let output = ''
    for (let func of functions) {
        // Blacklist
        if (functionBlackList.includes(func.name)) {
            output += `// Function ${func.name}() skipped\n\n`
            continue
        }

        // Function Declaration
        output += `/**
 * Umka bindings for ${func.name}().
 *
 * @see ${func.name}()
 */
void umka${func.name}(UmkaStackSlot *params, UmkaStackSlot *result) {\n`
        if (noopFunctions.includes(func.name)) {
            output += '    // Umka manages the memory of its strings and arrays.\n}\n\n'
            continue
        }

        let paramsInFunction = []
        if (func.params) {
            let index = 0
            for (let param of func.params) {
                if (getIsHiddenParam(func, param)) {
                    if (arrayFunctions[func.name]) {
                        output += `    int ${param.name} = 0;\n`
                        paramsInFunction.push('&' + param.name)
                    }
                    else {
                        paramsInFunction.push(param.name)
                    }
                    continue
                }
                if (arrayParamFunctions[func.name] && index == 0) {
                    const elementType = getArrayParamElementType(func)
                    const lengthName = arrayParamFunctions[func.name]
                    output += `    UmkaDynArray(${elementType}) *${param.name}Array = (void*)umkaGetParam(params, ${index++});\n`
                    output += `    int ${lengthName} = umkaGetDynArrayLen(${param.name}Array);\n`
                    output += `    ${param.type} ${param.name} = (${param.type})MemAlloc(${lengthName} * sizeof(${elementType}));\n`
                    output += `    if (${lengthName} > 0) memcpy(${param.name}, ${param.name}Array->data, ${lengthName} * sizeof(${elementType}));\n`
                    paramsInFunction.push(param.name)
                }
                else if (getIsRaylibStruct(param.type)) {
                    output += `    ${param.type}* ${param.name} = (${param.type}*)umkaGetParam(params, ${index++});\n`
                    paramsInFunction.push('*' + param.name)
                }
                else {
                    output += `    ${param.type} ${param.name} = ${buildParamType(func, param, index++)};\n`
                    paramsInFunction.push(param.name)
                }
            }
        }

        // Call the function
        const [returnVal, returnValAfter] = buildFunctionReturn(func)
        output += `    ${returnVal}${func.name}(${paramsInFunction.join(', ')})${returnValAfter};\n`

        // End the wrapper for the function
        output += '}\n\n';
    }
    return output
}

function getAllFunctions() {
    return raylib.raylib.functions
        .concat(raylib.raymath.functions)
        .concat(raylib.rlgl.functions)
}

const functionsImplementations = getFunctionImplementations(getAllFunctions())

/**
 * Writes the code to register the functions to Umka.
 */
function getFuncCalls(functions) {
    let output = ''
    for (let func of functions) {
        // Blacklist
        if (functionBlackList.includes(func.name)) {
            output += `    // Skipping ${func.name}\n`
            continue
        }

        output += `    // ${func.name}()\n    if (!umkaAddFunc(umka, "${func.name}", &umka${func.name})) {
        TraceLog(LOG_ERROR, "UMKA: Failed to add function ${func.name}()");
        return false;
    }\n`
    }
    return output
}
const umkaAddFuncCalls = getFuncCalls(getAllFunctions())

/**
 * Translates a raylib type over to an Umka type.
 */
function raylibTypeToUmka(type) {
    switch (type) {
        case 'double':
            return 'real'
        case 'unsigned int':
            return 'uint32'
        case 'char **':
            return '^str'
        case 'Rectangle **':
            return '^void'
        case 'const Vector3':
            return 'Vector3'
        case 'const Vector2 *':
            return '^Vector2'
        case 'const Matrix *':
            return '^Matrix'
        case 'const float *':
            return '^real32'
        case 'const GlyphInfo *':
            return '^void'
        case 'const int *':
            return '^int32'
        case 'const char **':
            return '^str'
        case 'int':
            return 'int32'
        case 'char':
            return 'char'
        case 'char *':
            return 'str'
        case 'float *':
            return '^real32'
        case 'rAudioBuffer *':
        case 'rAudioProcessor *':
            return '^void'
        case 'float[2]':
            return '[2]real32'
        case 'float[3]':
            return '[3]real32'
        case 'float[4]':
            return '[4]real32'
        case 'float[16]':
            return '[16]real32'
        case 'int[4]':
            return '[4]int32'
        case 'unsigned char':
            return 'uint8'
        case 'Transform **':
            return '^void'
        case 'float':
            return 'real32'
        case 'bool':
            return 'bool'
        case 'const char *':
            return 'str'
        case 'unsigned char *':
        case 'const unsigned char *':
            return '^uint8'
        case 'unsigned short *':
            return '^uint16'
        case 'unsigned int *':
            return '^uint32'
        case 'long':
            return 'int'
        case 'unsigned long':
        case 'unsigned long long':
            return 'uint'
        case 'void *':
        case 'const void *':
            return '^void'
        case 'char[32]':
            return '[32]char'
        case 'Rectangle *':
            return '^Rectangle'
        case 'Matrix[2]':
            return '[2]Matrix'
    }

    if (type.endsWith(' *')) {
        return '^' + raylibTypeToUmka(type.replace(' *', ''))
    }

    // Aliases resolve to their base type, as Umka treats declared types as distinct.
    const alias = getAllAliases().find(alias => alias.name == type)
    if (alias) {
        return raylibTypeToUmka(alias.type)
    }

    return `${type}`
}

/**
 * Retrieve all type aliases across all the raylib modules.
 */
function getAllAliases() {
    let names = []
    return [
        ...raylib.raylib.aliases,
        ...raylib.raymath.aliases,
        ...raylib.rlgl.aliases
    ].filter(alias => {
        if (names.includes(alias.name)) {
            return false
        }
        names.push(alias.name)
        return true
    })
}

// Track the line number for the module code.
let lineNumber = 1

/**
 * Structures to black list from displaying.
 */
const structureBlackList = [
    'rlVertexBuffer',
    'rlRenderBatch'
]

function getAllStructs() {
    // Grab all the structs across all libraries
    let structs = [
        ...raylib.raylib.structs,
        ...raylib.raymath.structs,
        ...raylib.rlgl.structs
    ]

    // Remove duplicate structs.
    let names = []
    structs = structs.filter(struct => {
        if (names.includes(struct.name)) {
            return false
        }
        names.push(struct.name)
        return true
    })
    return structs
}

/**
 * Get the structure code.
 */
const structures = getStructures(getAllStructs())

const callbacksBlacklist = [
    'TraceLogCallback',
    // 'LoadFileDataCallback',
    // 'SaveFileDataCallback',
    // 'LoadFileTextCallback',
    // 'SaveFileTextCallback',
    // 'AudioCallback'
]
function getCallbacks(callbacks) {
    let output = `        /* ${outputLineNumber()} */ "type (\\n"\n`

    for (let callback of callbacks) {
        if (callbacksBlacklist.includes(callback.name)) {
            output += `        // Skipped ${callback.name}\n`
            continue
        }
        let params = []

        for (let param of callback.params) {
            params.push(`${param.name}: ${raylibTypeToUmka(param.type)}`)
        }
        let returnType = raylibTypeToUmka(callback.returnType)
        returnType = returnType == 'void' ? '' : ': ' + returnType
        output += `        /* ${outputLineNumber()} */ "    ${callback.name} = fn(${params.join(', ')})${returnType}\\n"\n`
    }

    output += `        /* ${outputLineNumber()} */ ")\\n"`
    return output;
}


/**
 * Retrieve all callbacks across all the raylib modules.
 */
function getAllCallbacks() {

    let callbackNames = []

    let allCallbacks = [
        ...raylib.raylib.callbacks,
        ...raylib.raymath.callbacks,
        ...raylib.rlgl.callbacks
    ]

    allCallbacks = allCallbacks.filter(details => {
        if (callbackNames.includes(details.name)) {
            return false
        }
        callbackNames.push(details.name)
        return true
    })

    return allCallbacks
}
const callbacks = getCallbacks(getAllCallbacks())

function getModuleFunctionDeclarationsCleanParamName(name) {
    if (name == 'type') {
        return name + 'Input'
    }
    return name
}

/**
 * Builds the module declarations for the module.
 */
function getModuleFunctionDeclarations(functions) {
    let output = ''
    for (let func of functions) {
        // Blacklist
        if (functionBlackList.includes(func.name)) {
            output += `        // Skipping ${func.name}\n`
            continue
        }

        let paramList = []
        for (let [index, param] of getUmkaParams(func).entries()) {
            let paramName = getModuleFunctionDeclarationsCleanParamName(param.name)
            let paramType = raylibTypeToUmka(param.type)
            if (index == 0 && func.name in arrayParamFunctions) {
                paramType = '[]' + raylibTypeToUmka(getArrayParamElementType(func))
            }
            paramList.push(`${paramName}: ${paramType}`)
        }

        let returnType = ''
        if (arrayFunctions[func.name]) {
            returnType = `: []${raylibTypeToUmka(getArrayElementType(func))}`
        }
        else if (func.returnType && func.returnType != 'void') {
            returnType = `: ${raylibTypeToUmka(func.returnType)}`
        }

        output += `        /* ${outputLineNumber()} */ "fn ${func.name}*(${paramList.join(', ')})${returnType}\\n"\n`
    }
    return output
}
const moduleFunctionDeclarations = getModuleFunctionDeclarations(getAllFunctions())

/**
 * Increases the line number and outputs it in a clean format
 */
function outputLineNumber() {
    return String(lineNumber++).padStart(4, '0')
}

function getStructuresCleanFieldName(name) {
    // Protect against claimed Umka keywords
    switch (name) {
        case 'type': return '_type'
        case 'map': return '_map'
        case 'interface': return '_interface'
    }
    return name;
}

/**
 * Translates all structs into a valid Umka code.
 */
function getStructures(structs) {
    let output = `        /* ${outputLineNumber()} */ "type (\\n"\n`

    for (let struct of structs) {
        if (structureBlackList.includes(struct.name)) {
            continue
        }

        output += `        /* ${outputLineNumber()} */ "  ${struct.name}* = struct {\\n"\n`
        for (let field of struct.fields) {
            const cleanFieldName = getStructuresCleanFieldName(field.name)
            output += `        /* ${outputLineNumber()} */ "    ${cleanFieldName}: ${raylibTypeToUmka(field.type)}\\n"\n`
        }
        output += `        /* ${outputLineNumber()} */ "  }\\n"\n`
    }

    for (let alias of getAllAliases()) {
        output += `        /* ${outputLineNumber()} */ "  ${alias.name}* = ${raylibTypeToUmka(alias.type)}\\n"\n`
    }

    output += `        /* ${outputLineNumber()} */ ")\\n"`
    return output
}

function getAllEnums() {
    let enumNames = []

    let allEnums = [
        ...raylib.raylib.enums,
        ...raylib.raymath.enums,
        ...raylib.rlgl.enums
    ]

    allEnums = allEnums.filter(enumDetails => {
        if (enumNames.includes(enumDetails.name)) {
            return false
        }
        enumNames.push(enumDetails.name)
        return true
    })

    return allEnums
}

/**
 * Creates Umka code for all the given enums.
 */
function getEnums(enums) {
    let output = []

    for (let define of enums) {
        for (let val of define.values) {
            output.push(`        /* ${outputLineNumber()} */ "const ${val.name}* = ${val.value}\\n"`)
        }
    }
    return output.join('\n')
}
const enums = getEnums(getAllEnums())

// Blacklist of defines
const definesBlackList = []

function getDefines(defines) {
    let output = ''
    for (let define of defines) {
        // Blacklist
        if (definesBlackList.includes(define.name)) {
            continue
        }

        // Don't write any GUARDS
        if (define.type == 'GUARD') {
            continue
        }

        // Manually handle the colors.
        if (define.type == 'COLOR') {
            output += `        /* ${outputLineNumber()} */ "${define.name}* := ${define.value.replace('CLITERAL(Color)', 'Color')}\\n"\n`
            continue
        }

        if (define.type == 'STRING') {
            output += `        /* ${outputLineNumber()} */ "const ${define.name}* = \\"${define.value}\\"\\n"\n`
            continue
        }

        if (define.type == 'DOUBLE') {
            const value = Number.isInteger(define.value) ? define.value.toFixed(1) : define.value
            output += `        /* ${outputLineNumber()} */ "const ${define.name}* = ${value}\\n"\n`
            continue
        }

        if (define.type == 'FLOAT' || define.type == 'INT') {
            output += `        /* ${outputLineNumber()} */ "const ${define.name}* = ${define.value}\\n"\n`
            continue
        }

        if (define.type == 'FLOAT_MATH') {
            const value = define.value.replace(/(\d+\.\d+)f\b/g, '$1')
            output += `        /* ${outputLineNumber()} */ "const ${define.name}* = ${value}\\n"\n`
            continue
        }

        // Aliases of other constants
        if (define.type == 'UNKNOWN' && knownConstants.includes(define.value)) {
            output += `        /* ${outputLineNumber()} */ "const ${define.name}* = ${define.value}\\n"\n`
            continue
        }

        output += `        // Skipped define: ${define.name}\n`
    }
    return output
}

/**
 * Retrieve all defines across all the raylib modules.
 */
function getAllDefines() {

    let defineNames = []

    let allDefines = [
        ...raylib.raylib.defines,
        ...raylib.raymath.defines,
        ...raylib.rlgl.defines
    ]

    allDefines = allDefines.filter(defineDetails => {
        if (defineNames.includes(defineDetails.name)) {
            return false
        }
        defineNames.push(defineDetails.name)
        return true
    })

    return allDefines
}

const knownConstants = [
    ...getAllEnums().flatMap(e => e.values.map(v => v.name)),
    ...getAllDefines().map(d => d.name)
]
const defines = getDefines(getAllDefines())

const pkg = require('../package.json')
let code =
`/**********************************************************************************************
*
*   ${pkg.name} v${pkg.version} - ${pkg.description}
*
*   ${pkg.homepage}
*
*   DEPENDENCIES:
*       - raylib 6.2 https://www.raylib.com/
*       - Umka 1.5.7 https://github.com/vtereshkov/umka-lang
*
*   NOTE: Do not edit this file, as it is automatically generated.
*
*   LICENSE: ${pkg.license}
*
*   ${pkg.name} is licensed under an unmodified zlib/libpng license, which is an OSI-certified,
*   BSD-like license that allows static linking with closed source software:
*
*   Copyright (c) 2022-2026 ${pkg.author}
*
*   This software is provided "as-is", without any express or implied warranty. In no event
*   will the authors be held liable for any damages arising from the use of this software.
*
*   Permission is granted to anyone to use this software for any purpose, including commercial
*   applications, and to alter it and redistribute it freely, subject to the following restrictions:
*
*     1. The origin of this software must not be misrepresented; you must not claim that you
*     wrote the original software. If you use this software in a product, an acknowledgment
*     in the product documentation would be appreciated but is not required.
*
*     2. Altered source versions must be plainly marked as such, and must not be misrepresented
*     as being the original software.
*
*     3. This notice may not be removed or altered from any source distribution.
*
**********************************************************************************************/

#ifndef RAYLIB_UMKA_H_
#define RAYLIB_UMKA_H_

#if defined(__cplusplus)
extern "C" {
#endif

/**
 * Adds the raylib module to an Umka instance.
 *
 * @param umka The Umka instance you would like to add the raylib module to.
 *
 * @return True if it succeeds, false otherwise.
 */
bool umkaAddRaylib(void *umka);

#if defined(__cplusplus)
}
#endif

#endif  // RAYLIB_UMKA_H_

#ifdef RAYLIB_UMKA_IMPLEMENTATION
#ifndef RAYLIB_UMKA_IMPLEMENTATION_ONCE
#define RAYLIB_UMKA_IMPLEMENTATION_ONCE

// raylib.h
#ifndef RAYLIB_UMKA_RAYLIB_H
#define RAYLIB_UMKA_RAYLIB_H "raylib.h"
#endif
#include RAYLIB_UMKA_RAYLIB_H

// raymath.h
#ifndef RAYLIB_UMKA_RAYMATH_H
#define RAYLIB_UMKA_RAYMATH_H "raymath.h"
#endif
#include RAYLIB_UMKA_RAYMATH_H

// rlgl.h
#ifndef RAYLIB_UMKA_RLGL_H
#define RAYLIB_UMKA_RLGL_H "rlgl.h"
#endif
#include RAYLIB_UMKA_RLGL_H

// umka_api.h
#ifndef RAYLIB_UMKA_UMKA_API_H
#define RAYLIB_UMKA_UMKA_API_H "umka_api.h"
#endif
#include RAYLIB_UMKA_UMKA_API_H

#include <string.h>

#if defined(__cplusplus)
extern "C" {
#endif

${functionsImplementations}
/**
 * Umka implementation for TraceLog(). This is manually implemented.
 *
 * @see TraceLog()
 */
void umkaTraceLog(UmkaStackSlot *params, UmkaStackSlot *result) {
    int logType = umkaGetParam(params, 0)->intVal;
    const char* message = (const char*)umkaGetParam(params, 1)->ptrVal;
    TraceLog(logType, "%s", message);
}

/**
 * Adds the raylib module to the given Umka instance.
 *
 * @param umka The Umka environment to add the raylib module to.
 *
 * @return TRUE when the raylib module is successfully added, FALSE otherwise.
 */
bool umkaAddRaylib(void *umka) {
    // TraceLog() -- Manually implemented.
    if (!umkaAddFunc(umka, "TraceLog", &umkaTraceLog)) {
        return false;
    }

${umkaAddFuncCalls}
    /**
     * The code for the raylib umka module.
     */
    const char* moduleCode =
        // Structures
${structures}

        // Callbacks
${callbacks}

        // Function Declarations
${moduleFunctionDeclarations}
        // Enums
${enums}

        // Defines
${defines}
        // Custom functions
        "fn TraceLog*(errorType: int , message: str)\\n"

        // End of the module.
        " ";

    return umkaAddModule(umka, "raylib.um", moduleCode);
}

#if defined(__cplusplus)
}
#endif

#endif // RAYLIB_UMKA_IMPLEMENTATION_ONCE
#endif // RAYLIB_UMKA_IMPLEMENTATION
`

fs.writeFileSync(outputFile, code)
