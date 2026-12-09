(class_definition
  name: (identifier) @type)

(object_definition
  name: (identifier) @type)

(trait_definition
  name: (identifier) @type)

(class_parameter
  name: (identifier) @variable.parameter)

(interpolation
  (identifier) @none)

(interpolation
  (block) @none)

(type_definition
  name: (type_identifier) @type.definition)

(type_identifier) @type

(val_definition
  pattern: (identifier) @variable)

(var_definition
  pattern: (identifier) @variable)

(val_declaration
  name: (identifier) @variable)

(var_declaration
  name: (identifier) @variable)

(function_declaration
  name: (identifier) @function.method)

(function_definition
  name: (identifier) @function.method)

(import_declaration
  path: (identifier) @module)

(stable_identifier
  (identifier) @module)

((import_declaration
  path: (identifier) @type)
  (#match? @type "^[A-Z]"))

((stable_identifier
  (identifier) @type)
  (#match? @type "^[A-Z]"))

(stable_identifier
  (identifier) @module)

((stable_identifier
  (identifier) @type)
  (#match? @type "^[A-Z]"))

(call_expression
  function: (identifier) @function.call)

(call_expression
  function: (field_expression
    field: (identifier) @function.method.call))

((call_expression
  function: (identifier) @constructor)
  (#match? @constructor "^[A-Z]"))

(generic_function
  function: (identifier) @function.call)

(function_definition
  name: (identifier) @function)

(parameter
  name: (identifier) @variable.parameter)

(field_expression
  field: (identifier) @variable.member)

(field_expression
  value: (identifier) @type
  (#match? @type "^[A-Z]"))

(infix_expression
  operator: (identifier) @operator)

(infix_expression
  operator: (operator_identifier) @operator)

(infix_type
  operator: (operator_identifier) @operator)

(infix_type
  operator: (operator_identifier) @operator)

(interpolation
  "$" @punctuation.special)

[
  "abstract"
  "final"
  "lazy"
  "sealed"
  "private"
  "protected"
] @keyword.modifier

(annotation) @attribute

"new" @keyword.operator

[
  "("
  ")"
  "["
  "]"
  "{"
  "}"
] @punctuation.bracket

[
  "."
  ","
  ":"
] @punctuation.delimiter

"def" @keyword.function

(case_block
  (case_clause
    "case" @keyword.conditional))

(case_block
  (case_clause
    "=>" @punctuation.delimiter))

(operator_identifier) @operator

((identifier) @type
  (#match? @type "^[A-Z]"))

((identifier) @variable.builtin
  (#match? @variable.builtin "^this$"))

((identifier) @function.builtin
  (#match? @function.builtin "^super$"))
