# raylib
find_package(raylib)
find_package(umka)

# raylib-umka
add_executable(raylib-umka
    raylib-umka.c
)
target_link_libraries(raylib-umka PUBLIC
    raylib
    umka
    raylib-umka-h
)

# Web Configurations
if ("${PLATFORM}" STREQUAL "Web")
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
