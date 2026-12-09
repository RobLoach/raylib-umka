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
- [ ] raygui
- [ ] reasings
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

Strings returned from raylib are copied into Umka strings, so `UnloadFileText()` and `UnloadUTF8()` do nothing, and the `*Alloc()` text functions do not need `MemFree()`.

### Native Module

raylib can also be loaded by the stock Umka interpreter as a native module. Building creates `build/umi/raylib.umi` next to its [raylib.um](umi/raylib.um). Copy both next to your script, and `import "raylib.um"`.

``` bash
cmake -B build
cmake --build build
umka game.um
```

### Generator

The [raylib-umka.h](include/raylib-umka.h) and [umi/raylib.um](umi/raylib.um) files are generated automatically via [Node.js](https://nodejs.org):

``` bash
npm install
npm run generator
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
