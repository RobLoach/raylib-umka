const raylib = require('@raylib/api')
const path = require('path')
const fs = require('fs')

// Where to write the file to.
const outputFile = path.join(__dirname, '..', 'include', 'raylib-umka.h')

/**
 * The Umka modules to generate, along with the raylib APIs they bind.
 *
 * name: The Umka module name, registered as "<name>.um".
 * apis: The @raylib/api APIs bound within the module.
 * define: The define that opts into the module at compile time, when it is optional.
 * header: The default header to include for the module, when it is optional.
 */
const modules = [
    { name: 'raylib', apis: ['raylib', 'raymath', 'rlgl', 'rcamera'] },
    {
        name: 'raygui',
        apis: ['raygui'],
        define: 'RAYLIB_UMKA_RAYGUI',
        header: 'raygui.h',
        implementation: `#include <stdlib.h>

#ifndef RAYGUI_ICON_MAX_ICONS
#define RAYGUI_ICON_MAX_ICONS 512
#endif

/**
 * Counts the icon names returned from GuiLoadIcons(), which is a null-terminated list.
 */
static int umkaGuiIconNamesCount(char **names) {
    int count = 0;
    while (count < RAYGUI_ICON_MAX_ICONS && names[count] != NULL) count++;
    return count;
}

/**
 * Frees the icon names returned from GuiLoadIcons().
 */
static void umkaGuiUnloadIconNames(char **names) {
    if (names == NULL) return;
    for (int i = 0; i < RAYGUI_ICON_MAX_ICONS && names[i] != NULL; i++) {
#ifdef RAYGUI_FREE
        RAYGUI_FREE(names[i]);
#else
        free(names[i]);
#endif
    }
#ifdef RAYGUI_FREE
    RAYGUI_FREE(names);
#else
    free(names);
#endif
}

`,
    },
    { name: 'reasings', apis: ['reasings'], define: 'RAYLIB_UMKA_REASINGS', header: 'reasings.h' },
]

/**
 * Collects the API items of each module, skipping the ones an earlier module already declares.
 */
const apiKeys = ['functions', 'structs', 'aliases', 'callbacks', 'enums', 'defines']
for (let key of apiKeys) {
    let names = []
    for (let module of modules) {
        module[key] = module.apis.flatMap(api => raylib[api][key]).filter(item => {
            if (names.includes(item.name)) {
                return false
            }
            names.push(item.name)
            return true
        })
    }
}

/**
 * Retrieves the given API items across all modules.
 */
function getAll(key) {
    return modules.flatMap(module => module[key])
}

const allFunctions = getAll('functions')
const allStructs = getAll('structs')
const allAliases = getAll('aliases')
const allCallbacks = getAll('callbacks')
const allEnums = getAll('enums')
const allDefines = getAll('defines')

/**
 * Retrieves the name of the module declaring the given struct, alias or callback type.
 */
function getTypeModule(type) {
    const module = modules.find(module => ['structs', 'aliases', 'callbacks'].some(key => module[key].some(item => item.name == type)))
    return module ? module.name : null
}

/**
 * Capitalizes the first letter of the given name.
 */
function capitalize(name) {
    return name.charAt(0).toUpperCase() + name.slice(1)
}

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
 * Sees whether the given type is a raylib struct, or an alias of one, passed by value.
 */
function getIsRaylibStruct(type) {
    type = type.replace(/^const /, '')
    return allStructs.some(struct => struct.name == type) ||
        allAliases.some(alias => alias.name == type && !alias.type.endsWith('*'))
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
    GuiLoadIcons: { length: 'umkaGuiIconNamesCount(resultData)', free: 'umkaGuiUnloadIconNames', elementType: 'char *' },
    GuiLoadIconsFromMemory: { length: 'umkaGuiIconNamesCount(resultData)', free: 'umkaGuiUnloadIconNames', elementType: 'char *' },
}

/**
 * Functions taking an Umka dynamic array as a parameter.
 *
 * param: The name of the array parameter, when not the first one.
 * length: The length parameter hidden from Umka, which is given the array length.
 * owned: Whether the function frees the array, so it is given a copy of it.
 * buffer: Whether the function writes text to the []char array, so its last char is kept as the null terminator.
 * minLength: The minimum length of the array, when the function expects a fixed size buffer.
 */
const arrayParamFunctions = {
    UnloadFontData: { length: 'glyphCount', owned: true },
    UnloadModelAnimations: { length: 'animCount', owned: true },
    UnloadTextLines: { length: 'lineCount', owned: true },
    TextJoin: { length: 'count' },
    GuiLoadStyleFromMemory: { length: 'dataSize' },
    GuiLoadIconsFromMemory: { length: 'dataSize' },
    GuiListViewEx: { param: 'text', length: 'count' },
    GuiTabBarEx: { param: 'text', length: 'count' },
    GuiTextBox: { param: 'text', length: 'textSize', buffer: true },
    GuiTextInputBox: { param: 'text', length: 'textSize', buffer: true },
    GuiValueBoxFloat: { param: 'textValue', buffer: true, minLength: 32 },
}
/**
 * The functions freeing the arrays from arrayFunctions, which take the Umka arrays instead.
 */
const arrayFreeFunctions = Object.values(arrayFunctions)
    .map(details => details.free)
    .filter(name => name && name != 'MemFree' && allFunctions.some(func => func.name == name))
for (let name of arrayFreeFunctions) {
    if (!arrayParamFunctions[name]) {
        arrayParamFunctions[name] = { owned: true }
    }
}

/**
 * Functions that do nothing in Umka, as their strings and arrays are owned by Umka.
 */
const noopFunctions = [
    'UnloadFileText',
    'UnloadUTF8',
    ...arrayFreeFunctions,
]

/**
 * Retrieves the C element type of an array returning function.
 */
function getArrayElementType(func) {
    return arrayFunctions[func.name].elementType || func.returnType.replace(/ ?\*$/, '')
}

/**
 * Whether or not the parameter is the dynamic array parameter of a function from arrayParamFunctions.
 */
function getIsArrayParam(func, param) {
    const details = arrayParamFunctions[func.name]
    return details !== undefined && param.name == (details.param || func.params[0].name)
}

/**
 * Retrieves the C element type of the dynamic array parameter of a function from arrayParamFunctions.
 */
function getArrayParamElementType(func) {
    const loader = allFunctions.find(loader => arrayFunctions[loader.name] && arrayFunctions[loader.name].free == func.name)
    if (loader) {
        return getArrayElementType(loader)
    }
    const param = func.params.find(param => getIsArrayParam(func, param))
    return param.type.replace(/ ?\*$/, '')
}

/**
 * Whether or not the parameter is the length out-parameter of an array returning function, hidden from Umka.
 */
function getIsArrayLengthParam(func, param) {
    return arrayFunctions[func.name] !== undefined && param.type == 'int *' && param.name == arrayFunctions[func.name].length
}

/**
 * Whether or not the parameter is hidden from Umka.
 */
function getIsHiddenParam(func, param) {
    const details = arrayParamFunctions[func.name]
    return getIsArrayLengthParam(func, param) || (details !== undefined && details.length == param.name)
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
                    if (getIsArrayLengthParam(func, param)) {
                        output += `    int ${param.name} = 0;\n`
                        paramsInFunction.push('&' + param.name)
                    }
                    else {
                        paramsInFunction.push(param.name)
                    }
                    continue
                }
                if (getIsArrayParam(func, param)) {
                    const details = arrayParamFunctions[func.name]
                    const elementType = getArrayParamElementType(func)
                    const lengthName = details.length || `${param.name}Length`
                    output += `    UmkaDynArray(${elementType}) *${param.name}Array = (void*)umkaGetParam(params, ${index++});\n`
                    output += `    int ${lengthName} = umkaGetDynArrayLen(${param.name}Array);\n`
                    if (details.owned) {
                        output += `    ${param.type} ${param.name} = (${param.type})MemAlloc(${lengthName} * sizeof(${elementType}));\n`
                        output += `    if (${lengthName} > 0) memcpy(${param.name}, ${param.name}Array->data, ${lengthName} * sizeof(${elementType}));\n`
                    }
                    else {
                        output += `    ${param.type} ${param.name} = (${param.type})${param.name}Array->data;\n`
                    }
                    if (details.buffer) {
                        const minLength = details.minLength || 1
                        const returnZero = func.returnType == 'void' ? '' : 'umkaGetResult(params, result)->intVal = 0;\n        '
                        output += `    if (${lengthName} < ${minLength}) {
        TraceLog(LOG_WARNING, "UMKA: ${func.name}() requires a ${param.name} buffer of at least ${minLength} chars");
        ${returnZero}return;
    }
    ${param.name}[${lengthName} - 1] = '\\0';\n`
                    }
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


/**
 * Writes the table of functions to register to Umka.
 */
function getFuncCalls(functions) {
    let output = ''
    for (let func of functions) {
        if (!functionBlackList.includes(func.name)) {
            output += `        {"${func.name}", &umka${func.name}},\n`
        }
    }
    return output
}

/**
 * Translates a raylib type over to an Umka type, as referenced from within the given module.
 */
function raylibTypeToUmka(type, moduleName = 'raylib') {
    if (type.startsWith('const ')) {
        return raylibTypeToUmka(type.substring(6), moduleName)
    }

    switch (type) {
        case 'void':
        case 'bool':
        case 'char':
            return type
        case 'char *':
            return 'str'
        case 'unsigned char':
            return 'uint8'
        case 'unsigned short':
            return 'uint16'
        case 'int':
            return 'int32'
        case 'unsigned int':
            return 'uint32'
        case 'long':
            return 'int'
        case 'float':
            return 'real32'
        case 'double':
            return 'real'
        // Opaque types
        case 'rAudioBuffer':
        case 'rAudioProcessor':
            return 'void'
    }

    const array = type.match(/^(.+)\[(\d+)\]$/)
    if (array) {
        return `[${array[2]}]${raylibTypeToUmka(array[1], moduleName)}`
    }

    if (type.endsWith('*')) {
        return '^' + raylibTypeToUmka(type.slice(0, -1).trim(), moduleName)
    }

    // Aliases resolve to their base type, as Umka treats declared types as distinct.
    const alias = allAliases.find(alias => alias.name == type)
    if (alias) {
        return raylibTypeToUmka(alias.type, moduleName)
    }

    if (getIsRaylibStruct(type) || allCallbacks.some(callback => callback.name == type)) {
        const typeModule = getTypeModule(type)
        return typeModule == moduleName ? type : `${typeModule}::${type}`
    }

    throw new Error(`Unknown type ${type}`)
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


const callbacksBlacklist = [
    'TraceLogCallback',
    // 'LoadFileDataCallback',
    // 'SaveFileDataCallback',
    // 'LoadFileTextCallback',
    // 'SaveFileTextCallback',
    // 'AudioCallback'
]
function getCallbacks(module) {
    const callbacks = module.callbacks
    if (callbacks.length == 0) {
        return ''
    }
    let output = `        /* ${outputLineNumber()} */ "type (\\n"\n`

    for (let callback of callbacks) {
        if (callbacksBlacklist.includes(callback.name)) {
            output += `        // Skipped ${callback.name}\n`
            continue
        }
        let params = []

        for (let param of callback.params) {
            params.push(`${getCleanName(param.name)}: ${raylibTypeToUmka(param.type, module.name)}`)
        }
        let returnType = raylibTypeToUmka(callback.returnType, module.name)
        returnType = returnType == 'void' ? '' : ': ' + returnType
        output += outputDescription(callback, '    ')
        output += `        /* ${outputLineNumber()} */ "    ${callback.name} = fn(${params.join(', ')})${returnType}\\n"\n`
    }

    output += `        /* ${outputLineNumber()} */ ")\\n"\n`
    return output
}


/**
 * Renames identifiers that clash with Umka keywords.
 */
function getCleanName(name) {
    const keywords = [
        'break', 'case', 'const', 'continue', 'default', 'else', 'enum', 'fn', 'for', 'import',
        'interface', 'if', 'in', 'map', 'return', 'str', 'struct', 'switch', 'type', 'var', 'weak'
    ]
    return keywords.includes(name) ? '_' + name : name
}

/**
 * Builds the module declarations for the module.
 */
function getModuleFunctionDeclarations(module) {
    let output = ''
    for (let func of module.functions) {
        // Blacklist
        if (functionBlackList.includes(func.name)) {
            output += `        // Skipping ${func.name}\n`
            continue
        }

        let paramList = []
        for (let param of getUmkaParams(func)) {
            let paramName = getCleanName(param.name)
            let paramType = raylibTypeToUmka(param.type, module.name)
            if (getIsArrayParam(func, param)) {
                paramType = '[]' + raylibTypeToUmka(getArrayParamElementType(func), module.name)
            }
            paramList.push(`${paramName}: ${paramType}`)
        }

        let returnType = ''
        if (arrayFunctions[func.name]) {
            returnType = `: []${raylibTypeToUmka(getArrayElementType(func), module.name)}`
        }
        else if (func.returnType && func.returnType != 'void') {
            returnType = `: ${raylibTypeToUmka(func.returnType, module.name)}`
        }

        output += outputDescription(func)
        output += `        /* ${outputLineNumber()} */ "fn ${func.name}*(${paramList.join(', ')})${returnType}\\n"\n`
    }
    return output
}

/**
 * Increases the line number and outputs it in a clean format
 */
function outputLineNumber() {
    return String(lineNumber++).padStart(4, '0')
}

/**
 * Outputs the description of the given API item as an Umka comment.
 */
function outputDescription(item, indent = '') {
    if (!item.description) {
        return ''
    }
    const description = item.description.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    return `        /* ${outputLineNumber()} */ "${indent}// ${description}\\n"\n`
}

/**
 * Translates all structs into a valid Umka code.
 */
function getStructures(module) {
    if (module.structs.length == 0 && module.aliases.length == 0) {
        return ''
    }
    let output = `        /* ${outputLineNumber()} */ "type (\\n"\n`

    for (let struct of module.structs) {
        if (structureBlackList.includes(struct.name)) {
            continue
        }

        output += outputDescription(struct, '  ')
        output += `        /* ${outputLineNumber()} */ "  ${struct.name}* = struct {\\n"\n`
        for (let field of struct.fields) {
            const cleanFieldName = getCleanName(field.name)
            output += `        /* ${outputLineNumber()} */ "    ${cleanFieldName}: ${raylibTypeToUmka(field.type, module.name)}\\n"\n`
        }
        output += `        /* ${outputLineNumber()} */ "  }\\n"\n`
    }

    for (let alias of module.aliases) {
        output += outputDescription(alias, '  ')
        output += `        /* ${outputLineNumber()} */ "  ${alias.name}* = ${raylibTypeToUmka(alias.type, module.name)}\\n"\n`
    }

    output += `        /* ${outputLineNumber()} */ ")\\n"\n`
    return output
}

/**
 * Creates Umka code for all the given enums.
 */
function getEnums(enums) {
    let output = ''

    for (let enumDetails of enums) {
        output += outputDescription(enumDetails)
        output += `        /* ${outputLineNumber()} */ "type ${enumDetails.name}* = int32\\n"\n`
        for (let val of enumDetails.values) {
            output += outputDescription(val)
            output += `        /* ${outputLineNumber()} */ "const ${val.name}* = ${val.value}\\n"\n`
        }
    }
    return output
}

// Blacklist of defines
const definesBlackList = []

function getDefines(module) {
    let output = ''
    for (let define of module.defines) {
        // Blacklist
        if (definesBlackList.includes(define.name)) {
            continue
        }

        // Don't write any GUARDS
        if (define.type == 'GUARD') {
            continue
        }

        let value = null
        switch (define.type) {
            case 'COLOR':
                value = define.value.replace('CLITERAL(Color)', raylibTypeToUmka('Color', module.name))
                break
            case 'STRING':
                value = `\\"${define.value}\\"`
                break
            case 'DOUBLE':
                value = Number.isInteger(define.value) ? define.value.toFixed(1) : define.value
                break
            case 'FLOAT':
            case 'INT':
                value = define.value
                break
            case 'FLOAT_MATH':
                value = define.value.replace(/(\d+\.\d+)f\b/g, '$1')
                break
            case 'UNKNOWN':
                // Aliases of other constants
                if (knownConstants.includes(define.value)) {
                    value = define.value
                }
                break
        }

        if (value !== null) {
            output += outputDescription(define)
            if (define.type == 'COLOR') {
                output += `        /* ${outputLineNumber()} */ "${define.name}* := ${value}\\n"\n`
            }
            else {
                output += `        /* ${outputLineNumber()} */ "const ${define.name}* = ${value}\\n"\n`
            }
            continue
        }

        output += `        // Skipped define: ${define.name}\n`
    }
    return output
}

const knownConstants = [
    ...allEnums.flatMap(e => e.values.map(v => v.name)),
    ...allDefines.map(d => d.name)
]

/**
 * Builds the Umka source code of the given module, as C string literals.
 */
function getModuleCode(module, importRaylib = false) {
    lineNumber = 1
    let output = ''
    if (importRaylib) {
        output += `        /* ${outputLineNumber()} */ "import \\"raylib.um\\"\\n"\n`
    }
    const structures = getStructures(module)
    if (structures) {
        output += `        // Structures\n${structures}\n`
    }
    const callbacks = getCallbacks(module)
    if (callbacks) {
        output += `        // Callbacks\n${callbacks}\n`
    }
    output += `        // Function Declarations\n${getModuleFunctionDeclarations(module)}\n`
    const enums = getEnums(module.enums)
    if (enums) {
        output += `        // Enums\n${enums}\n`
    }
    const defines = getDefines(module)
    if (defines) {
        output += `        // Defines\n${defines}\n`
    }
    if (module.name == 'raylib') {
        output += `        // Custom functions\n        "fn TraceLog*(errorType: int , message: str)\\n"\n\n`
    }
    // Modules referring to raylib types need to import it.
    if (!importRaylib && output.includes('raylib::')) {
        return getModuleCode(module, true)
    }
    return output
}

/**
 * Builds the function that adds the given module to an Umka instance.
 */
function getModuleAddFunction(module) {
    const isRaylib = module.name == 'raylib'
    let output = `/**
 * Adds the ${module.name} module to the given Umka instance.
 *
 * @param umka The Umka environment to add the ${module.name} module to.
 *
 * @return TRUE when the ${module.name} module is successfully added, FALSE otherwise.
 */
${isRaylib ? '' : 'static '}bool umkaAdd${capitalize(module.name)}(void *umka) {
    static const RaylibUmkaFunction functions[] = {
${isRaylib ? '        // TraceLog() -- Manually implemented.\n        {"TraceLog", &umkaTraceLog},\n' : ''}${getFuncCalls(module.functions)}    };

    if (!umkaAddRaylibFunctions(umka, functions, sizeof(functions) / sizeof(functions[0]))) {
        return false;
    }
`
    if (isRaylib) {
        for (let extra of modules.slice(1)) {
            output += `
#if defined(${extra.define})
    if (!umkaAdd${capitalize(extra.name)}(umka)) {
        return false;
    }
#endif
`
        }
    }
    output += `
    /**
     * The code for the ${module.name} umka module.
     */
    const char* moduleCode =
${getModuleCode(module)}        // End of the module.
        " ";

    return umkaAddModule(umka, "${module.name}.um", moduleCode);
}
`
    return output
}

/**
 * Builds the header include of an optional module, which is only included when its define is set.
 */
function getOptionalModuleInclude(module) {
    const headerDefine = `${module.define}_H`
    return `// ${module.header}
#if defined(${module.define})
#ifndef ${headerDefine}
#define ${headerDefine} "${module.header}"
#endif
#include ${headerDefine}
#endif

`
}

/**
 * Builds the implementation of an optional module, which is only compiled when its define is set.
 */
function getOptionalModule(module) {
    return `#if defined(${module.define})

${module.implementation || ''}${getFunctionImplementations(module.functions)}${getModuleAddFunction(module)}
#endif // ${module.define}

`
}

const raylibModule = modules[0]
const optionalModules = modules.slice(1)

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
 * Adds the raylib module to an Umka instance, along with the optional modules that are enabled.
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

// rcamera.h
#ifndef RAYLIB_UMKA_RCAMERA_H
#define RAYLIB_UMKA_RCAMERA_H "rcamera.h"
#endif
#include RAYLIB_UMKA_RCAMERA_H

${optionalModules.map(getOptionalModuleInclude).join('')}// umka_api.h
#ifndef RAYLIB_UMKA_UMKA_API_H
#define RAYLIB_UMKA_UMKA_API_H "umka_api.h"
#endif
#include RAYLIB_UMKA_UMKA_API_H

#include <string.h>

#if defined(__cplusplus)
extern "C" {
#endif

/**
 * A function to register to Umka.
 */
typedef struct RaylibUmkaFunction {
    const char *name;
    UmkaExternFunc func;
} RaylibUmkaFunction;

/**
 * Registers the given functions to the Umka instance.
 */
static bool umkaAddRaylibFunctions(void *umka, const RaylibUmkaFunction *functions, size_t count) {
    for (size_t i = 0; i < count; i++) {
        if (!umkaAddFunc(umka, functions[i].name, functions[i].func)) {
            TraceLog(LOG_ERROR, "UMKA: Failed to add function %s()", functions[i].name);
            return false;
        }
    }
    return true;
}

${getFunctionImplementations(raylibModule.functions)}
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

${optionalModules.map(getOptionalModule).join('')}${getModuleAddFunction(raylibModule)}
#if defined(__cplusplus)
}
#endif

#endif // RAYLIB_UMKA_IMPLEMENTATION_ONCE
#endif // RAYLIB_UMKA_IMPLEMENTATION
`

if (require.main === module) {
    fs.writeFileSync(outputFile, code)
}

module.exports = {
    code,
    modules,
    allFunctions,
    allStructs,
    allCallbacks,
    functionBlackList,
    structureBlackList,
    callbacksBlacklist,
    getUmkaParams,
    raylibTypeToUmka,
}
