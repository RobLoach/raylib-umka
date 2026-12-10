# RAYGUI_VERSION
# todo: Switch to FindPackageHandleStandardArgs
if (NOT RAYGUI_VERSION)
    # raygui 5.1-dev, matching the raygui API from @raylib/api 6.2.0
    set(RAYGUI_VERSION "8b9ac6a6ec4497ae0ddb86a62af814ebad607ba8")
endif()

include(FetchContent)
FetchContent_Declare(
    raygui
    GIT_REPOSITORY https://github.com/raysan5/raygui.git
    GIT_TAG ${RAYGUI_VERSION}
)
FetchContent_MakeAvailable(raygui)

# raygui is a header-only library, so expose its src folder.
if (NOT TARGET raygui)
    add_library(raygui INTERFACE)
    target_include_directories(raygui INTERFACE ${raygui_SOURCE_DIR}/src)
endif()
