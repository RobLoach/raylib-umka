find_package(raylib)
find_package(umka)

# raylib.umi
add_library(raylib-umi SHARED raylib.c)
set_target_properties(raylib-umi PROPERTIES
    OUTPUT_NAME "raylib"
    PREFIX ""
    SUFFIX ".umi"
    WINDOWS_EXPORT_ALL_SYMBOLS ON
)
# Umka is not linked, as the .umi reaches it through the instance's API table.
target_include_directories(raylib-umi PRIVATE ${UMKA_SRC_DIR})
target_link_libraries(raylib-umi PRIVATE raylib raylib-umka-h)

# raylib.um, which Umka pairs with raylib.umi by name.
configure_file(raylib.um raylib.um COPYONLY)

if (BUILD_TESTING)
    # The stock Umka interpreter, with native module loading enabled.
    add_executable(umka-cli ${UMKA_SRC} ${UMKA_SRC_DIR}/umka.c)
    set_target_properties(umka-cli PROPERTIES OUTPUT_NAME "umka")
    target_compile_definitions(umka-cli PRIVATE UMKA_STATIC UMKA_EXT_LIBS)
    target_link_libraries(umka-cli PRIVATE ${UMKA_LIBS} ${CMAKE_DL_LIBS})

    # Run the raylib-umka tests against raylib.umi.
    configure_file(${PROJECT_SOURCE_DIR}/tests/raylib-umka-tests.um raylib-umka-tests.um COPYONLY)
    configure_file(${PROJECT_SOURCE_DIR}/tests/Assert.um Assert.um COPYONLY)
    add_test(
        NAME raylib-umi-tests
        COMMAND umka-cli raylib-umka-tests.um
        WORKING_DIRECTORY ${CMAKE_CURRENT_BINARY_DIR}
    )
endif()
