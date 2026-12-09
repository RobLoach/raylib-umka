# RAYLIB_VERSION
# todo: Switch to FindPackageHandleStandardArgs
if (NOT RAYLIB_VERSION)
    set(RAYLIB_VERSION "6.2")
endif()

include(FetchContent)
set(FETCHCONTENT_QUIET NO)
set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_GAMES    OFF CACHE BOOL "" FORCE)
FetchContent_Declare(
    raylib
    GIT_REPOSITORY https://github.com/raysan5/raylib.git
    GIT_TAG ${RAYLIB_VERSION}
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(raylib)
