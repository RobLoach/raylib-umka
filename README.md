[![raylib-umka Logo](examples/textures/resources/raylib_logo.png)](https://robloach.github.io/raylib-umka/)

# raylib-umka

[Umka](https://github.com/vtereshkov/umka-lang) scripting language bindings for [raylib](https://github.com/raysan5/raylib), a simple and easy-to-use library to enjoy videogames programming.

> [Go to Playground](https://robloach.github.io/raylib-umka/)

## Example

``` umka
import "raylib.um"

fn main() {
    screenWidth := 800
    screenHeight := 450

    raylib::InitWindow(screenWidth, screenHeight, "Hello World!")

    raylib::SetTargetFPS(60)

    for !raylib::WindowShouldClose() {

        raylib::BeginDrawing()

        raylib::ClearBackground(raylib::RAYWHITE)

        raylib::DrawText("Congrats! You created your first raylib-umka window!", 150, 200, 20, raylib::LIGHTGRAY)

        raylib::EndDrawing()
    }
    raylib::CloseWindow()
}
```

``` bash
raylib-umka core_basic_window.um
```

[![Screenshot of core_basic_window.um](examples/core/core_basic_window.png)](examples/core/core_basic_window.um)

## Features

- [x] raylib
- [x] raymath
- [x] raygui
- [x] rcamera
- [x] reasings
- [x] rlgl

## Development

Some information about how to compile the Umka bindings.

### API

To integrate the raylib Umka module into your own Umka instance...

``` c
#define RAYLIB_UMKA_IMPLEMENTATION
#include "raylib-umka.h"

// ...

umkaAddRaylib(umka);
```

`umkaAddRaylib()` registers the `raylib.um` module, which includes raylib, raymath, rlgl and rcamera.

### Optional Modules

Define the following before including `raylib-umka.h` to also register these modules with `umkaAddRaylib()`:

| Define | Module | Header | Description |
| ------ | ------ | ------ | ----------- |
| `RAYLIB_UMKA_RAYGUI` | `raygui.um` | [raygui.h](https://github.com/raysan5/raygui) | Immediate-mode GUI controls, like `raygui::GuiButton()` |
| `RAYLIB_UMKA_REASINGS` | `reasings.um` | [reasings.h](https://github.com/raysan5/raylib/blob/master/examples/shapes/reasings.h) | Easing functions, like `reasings::EaseQuadIn()` |

The headers are included from the include path, or from `RAYLIB_UMKA_RAYGUI_H` and `RAYLIB_UMKA_REASINGS_H` when defined. Define `RAYGUI_IMPLEMENTATION` in one file to compile raygui along with the bindings.

``` c
#define RAYLIB_UMKA_RAYGUI
#define RAYGUI_IMPLEMENTATION
#define RAYLIB_UMKA_REASINGS
#define RAYLIB_UMKA_IMPLEMENTATION
#include "raylib-umka.h"
```

The modules refer to raylib types through `raylib.um`, like `raylib::Rectangle`. raygui controls return `int32`, and take pointers for the values they change. Text lists, like in `GuiListViewEx()`, are `[]str`. Editable text, like in `GuiTextBox()`, is a `[]char` buffer created with `make()`, as its length is the text size, and its last char is kept as the null terminator.

``` umka
import (
    "raylib.um"
    "raygui.um"
    "reasings.um"
)

fn main() {
    raylib::InitWindow(400, 200, "raygui")
    var value: real32 = 0.5
    text := make([]char, 64)
    for !raylib::WindowShouldClose() {
        raylib::BeginDrawing()
        raylib::ClearBackground(raylib::RAYWHITE)
        if raygui::GuiButton(raylib::Rectangle{20, 20, 120, 30}, "Reset") != 0 {
            value = reasings::EaseQuadIn(0.5, 0, 1, 1)
        }
        raygui::GuiSlider(raylib::Rectangle{60, 70, 200, 20}, "Min", "Max", &value, 0, 1)
        raygui::GuiTextBox(raylib::Rectangle{20, 110, 240, 30}, text, true)
        raylib::DrawText(str(text), 20, 150, 20, raylib::GRAY)
        raylib::EndDrawing()
    }
    raylib::CloseWindow()
}
```

`TextJoin()` takes a `[]str`. Strings returned from raylib are copied into Umka strings, so `UnloadFileText()` and `UnloadUTF8()` do nothing, and the `*Alloc()` text functions do not need `MemFree()`.

Functions returning C arrays, like `LoadImageColors()`, `LoadFileData()` and `LoadCodepoints()`, return Umka dynamic arrays instead, so use `len()` rather than a count out-parameter. String lists, like `TextSplit()`, `LoadTextLines()` and `LoadDirectoryFiles()`, return `[]str`. Their matching `Unload*()` functions do nothing. Pointer fields within structs, like `Model.meshes` or `Font.glyphs`, remain raw pointers.

Type aliases like `Texture2D`, `Camera` and `Quaternion` are available, but Umka treats them as distinct types. Functions use the base types (`Texture`, `Camera3D`, `Vector4`), so convert explicitly when needed: `raylib::Texture(texture2D)`.

### Generator

The [raylib-umka.h](include/raylib-umka.h) file is generated automatically via [Node.js](https://nodejs.org):

``` bash
npm install
npm run generator
npm run test:generator
```

### Compiling

While raylib-umka uses CMake, it could be used in other build systems.

#### Desktop
``` bash
cmake -B build
cmake --build build
ctest --test-dir build
build/bin/raylib-umka examples/core/core_basic_window.um
```

#### Web

``` bash
emcmake cmake -B build -DPLATFORM=Web -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

## License

*raylib-umka* is licensed under an unmodified zlib/libpng license, which is an OSI-certified, BSD-like license that allows static linking with closed source software. Check [LICENSE](LICENSE) for further details.
