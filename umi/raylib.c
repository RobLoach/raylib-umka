/**
 * raylib.umi: raylib as an Umka native module.
 *
 * Exports the umka* wrappers from raylib-umka.h, which raylib.um declares and calls.
 */
#include "raylib.h"

#define RAYLIB_UMKA_UMI
#define RAYLIB_UMKA_IMPLEMENTATION
#include "raylib-umka.h"
