#include <stddef.h>

#include "raylib.h"
#include "umka_api.h"

// Optional modules
#define RAYLIB_UMKA_RAYGUI
#define RAYGUI_IMPLEMENTATION
#define RAYLIB_UMKA_REASINGS

#define RAYLIB_UMKA_IMPLEMENTATION
#include "raylib-umka.h"

#ifdef PLATFORM_WEB
#ifndef RAYLIB_UMKA_EMSCRIPTEN_H
#define RAYLIB_UMKA_EMSCRIPTEN_H <emscripten/emscripten.h>
#endif
#include RAYLIB_UMKA_EMSCRIPTEN_H
#endif

// Emscripten define to keep the function defined
#ifndef EMSCRIPTEN_KEEPALIVE
#define EMSCRIPTEN_KEEPALIVE
#endif

/**
 * The Umka instance used to maintain the scripting environment.
 */
void *umka;

/**
 * The update() call context, kept global so it outlives runCode() on the web.
 */
UmkaFuncContext updateCall;

/**
 * Logs the last Umka error.
 */
void umkaLogError(void) {
    UmkaError *error = umkaGetError(umka);
    TraceLog(LOG_ERROR, "UMKA: %s (%d, %d): %s", error->fileName, error->line, error->pos, error->msg);
}

/**
 * Stops the running script, closes the window, and frees the Umka instance.
 *
 * @param callClose Whether or not to call the script's close() function.
 */
void umkaStop(bool callClose) {
    // Stop the main loop if needed.
    #if defined(PLATFORM_WEB)
        emscripten_cancel_main_loop();
    #endif

    // Call the close function if needed.
    UmkaFuncContext closeCall;
    if (callClose && umkaAlive(umka) && umkaGetFunc(umka, NULL, "close", &closeCall)) {
        umkaCall(umka, &closeCall);
    }

    // Close the window if the application didn't do it.
    if (IsWindowReady()) {
        CloseWindow();
    }

    // Clean up the umka instace.
    umkaFree(umka);
    umka = NULL;
}

/**
 * Emscripten update callback.
 */
void umkaUpdate(void* userData) {
    bool failed = umkaCall(umka, &updateCall) != 0;
    if (failed) {
        umkaLogError();
    }

    if (failed || !umkaAlive(umka)) {
        umkaStop(!failed);
    }
}

/**
 * Executes the given source string, and names it by the given fileName.
 *
 * @return True of false depending on whether or not the code was run successfully.
 */
EMSCRIPTEN_KEEPALIVE bool runCode(const char* fileName, const char* sourceString) {
    if (umka != NULL) {
        umkaStop(true);
    }

    // Create the Umka instance.
    umka = umkaAlloc();
    bool result = umka != NULL;

    // Initialize based on the given string.
    if (result) {
        result = umkaInit(umka, fileName, sourceString, 1024* 1024, NULL, 0, NULL, false, false, NULL);
    }

    // Add the raylib module to umka.
    if (result) {
        result = umkaAddRaylib(umka);
    }

    // Compile the script.
    if (result) {
        result = umkaCompile(umka);
    }

    // Make sure it runs in the correct folder.
    if (fileName != NULL) {
        ChangeDirectory(GetDirectoryPath(fileName)); // Logs a warning on failure
    }

    if (result) {
        // main()
        UmkaFuncContext mainCall;
        if (umkaGetFunc(umka, NULL, "main", &mainCall)) {
            result = umkaCall(umka, &mainCall) == 0;
        }

        // init()
        UmkaFuncContext initCall;
        if (result && umkaAlive(umka) && umkaGetFunc(umka, NULL, "init", &initCall)) {
            result = umkaCall(umka, &initCall) == 0;
        }

        // update()
        if (result && umkaAlive(umka) && umkaGetFunc(umka, NULL, "update", &updateCall)) {
            // Start the Game Loop
            #if defined(PLATFORM_WEB)
                // fps = 0 uses requestAnimationFrame; SetTargetFPS() is ignored on the web.
                emscripten_set_main_loop_arg(umkaUpdate, NULL, 0, 1);
            #else
                // Stop running if the Window or App have been told to close.
                while (!WindowShouldClose() && umkaAlive(umka)) {
                    if (umkaCall(umka, &updateCall) != 0) {
                        result = false;
                        break;
                    }
                }
            #endif
        }

        // close()
        UmkaFuncContext closeCall;
        if (result && umkaAlive(umka) && umkaGetFunc(umka, NULL, "close", &closeCall)) {
            result = umkaCall(umka, &closeCall) == 0;
        }
    }

    if (umka == NULL) {
        TraceLog(LOG_ERROR, "UMKA: Failed to allocate the Umka instance");
        return false;
    }

    if (!result) {
        umkaLogError();
    }

    umkaFree(umka);
    umka = NULL;

    return result;
}

/**
 * Entry point for the application.
 */
int main(int argc, char *argv[]) {
    const char* fileToLoad = (argc > 1) ? argv[1] : "main.um";

    // Display some help information in the file isn't found.
    if (!FileExists(fileToLoad)) {
        TraceLog(LOG_ERROR, "File not found %s", fileToLoad);
        return 1;
    }

    // Load the contents of the file.
    char* fileText = LoadFileText(fileToLoad);
    bool result = (fileText != NULL) && (fileText[0] != '\0');

    // Run the code if it loaded correctly.
    if (result) {
        result = runCode(fileToLoad, fileText);
    }
    UnloadFileText(fileText);

    return result ? 0 : 1;
}
