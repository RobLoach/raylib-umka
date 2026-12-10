# raylib
find_package(raylib)
find_package(umka)
find_package(raygui)

# raylib-umka
add_executable(raylib-umka
    raylib-umka.c
)
target_link_libraries(raylib-umka PUBLIC
    raylib
    umka
    raygui
    raylib-umka-h
)

# reasings.h is shipped within raylib's examples.
target_include_directories(raylib-umka PRIVATE
    ${raylib_SOURCE_DIR}/examples/shapes
)

# Web Configurations
if ("${PLATFORM}" STREQUAL "Web")
    # Embed the examples into /examples for the playground's example picker.
    set(EXAMPLES_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../examples")
    file(GLOB_RECURSE EXAMPLE_FILES CONFIGURE_DEPENDS RELATIVE "${EXAMPLES_DIR}"
        "${EXAMPLES_DIR}/*.um"
        "${EXAMPLES_DIR}/*/resources/*"
    )
    list(FILTER EXAMPLE_FILES EXCLUDE REGEX "(^|/)wip_")
    foreach(EXAMPLE_FILE ${EXAMPLE_FILES})
        target_link_options(raylib-umka PRIVATE
            "SHELL:--embed-file ${EXAMPLES_DIR}/${EXAMPLE_FILE}@/examples/${EXAMPLE_FILE}"
        )
        set_property(TARGET raylib-umka APPEND PROPERTY LINK_DEPENDS "${EXAMPLES_DIR}/${EXAMPLE_FILE}")
    endforeach()

    set_target_properties(raylib-umka PROPERTIES
        SUFFIX ".html"
        OUTPUT_NAME "index"
    )
    target_link_options(raylib-umka PRIVATE
        "--shell-file=${CMAKE_CURRENT_SOURCE_DIR}/shell.html"
        -sASSERTIONS
        -sALLOW_MEMORY_GROWTH
        -sEXPORTED_RUNTIME_METHODS=ccall,cwrap
        -sASYNCIFY
        -sSINGLE_FILE
        -sUSE_GLFW=3
    )
    set_property(TARGET raylib-umka APPEND PROPERTY LINK_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/shell.html")
endif()
