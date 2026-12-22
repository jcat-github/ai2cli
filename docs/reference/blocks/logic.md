# MIT App Inventor Logic Blocks

> Source: <https://ai2a.appinventor.mit.edu/reference/blocks/logic.html>

> **DSL syntax:** Each block section below shows its `.ai2` DSL equivalent. Blocks marked "Not modeled natively" can be written with the `raw_xml """..."""` escape hatch; see [DSL_GUIDE.md](../../DSL_GUIDE.md).

- [true](#true)
- [false](#false)
- [not](#not)
- [=](#=)
- [≠](#not=)
- [and](#and)
- [or](#or)

### true

**DSL syntax:** `true`


Represents the constant value true. Use it for setting boolean property values of components, or as the value of a variable that represents a condition.

### false

**DSL syntax:** `false`


Represents the constant value false. Use it for setting boolean property values of components, or as the value of a variable that represents a condition.

### not

**DSL syntax:** `not expr`


Performs logical negation, returning false if the input is true, and true if the input is false.

### = {#=}

**DSL syntax:** `a == b` (`logic_compare` for non-text operands; `text_compare` is emitted automatically when either side is a string literal, `.Text` property, `join`, or `..`)


Tests whether its arguments are equal.

- Two numbers are equal if they are numerically equal, for example, 1 is equal to 1.0.
- Two text blocks are equal if they have the same characters in the same order, with the same case. For example, banana is not equal to Banana.
- Numbers and text are equal if the number is numerically equal to a number that would be printed with that text. For example, 12.0 is equal to the result of joining the first character of 1A to the last character of Teafor2.
- Two lists are equal if they have the same number of elements and the corresponding elements are equal.

Acts exactly the same as the = block found in Math

### ≠ {#not=}

**DSL syntax:** `a != b` (`logic_compare` for non-text operands; `text_compare` is emitted automatically when either side is a string literal, `.Text` property, `join`, or `..`)


Tests to see whether two arguments are not equal.

### and

**DSL syntax:** `a and b`


Tests whether all of a set of logical conditions are true. The result is true if and only if all the tested conditions are true. The number of tests can be expanded using the [mutator](https://ai2a.appinventor.mit.edu/reference/concepts/mutators.html). The conditions are tested left to right, and the testing stops as soon as one of the conditions is false. If there are no conditions to test, then the result is true. You can consider this to be a logician’s joke.

### or

**DSL syntax:** `a or b`


Tests whether any of a set of logical conditions are true. The result is true if one or more of the tested conditions are true. The number of tests can be expanded using the [mutator](https://ai2a.appinventor.mit.edu/reference/concepts/mutators.html). The conditions are tested left to right, and the testing stops as soon as one of the conditions is true. If there are no conditions to test, then the result is false.
