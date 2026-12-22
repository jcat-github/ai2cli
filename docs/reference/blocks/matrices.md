# MIT App Inventor Matrix Blocks

> Source: <https://ai2a.appinventor.mit.edu/reference/blocks/matrices.html>

> **DSL syntax:** Each block section below shows its `.ai2` DSL equivalent. Blocks marked "Not modeled natively" can be written with the `raw_xml """..."""` escape hatch; see [DSL_GUIDE.md](../../DSL_GUIDE.md).

- [create matrix](#creatematrix)
- [create multidimensional matrix](#creatematrixmultidim)
- [get matrix row](#getrow)
- [get matrix column](#getcolumn)
- [get matrix cell](#getcell)
- [set matrix cell](#setcell)
- [matrix +](#matrixadd)
- [matrix -](#matrixsubtract)
- [matrix *](#matrixmultiply)
- [matrix ^](#matrixpower)
- [matrix inverse](#inverse)
- [matrix transpose](#transpose)
- [matrix rotate left](#rotateleft)
- [matrix rotate right](#rotateright)

### create a matrix

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_create`.


Creates a 2x2 matrix initialized with cell values of 0. Dimensions and cell values can be mutated.

### create multidimensional matrix

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_create_multidim`.


Creates a multidimensional matrix initialized with cell values of 0. Dimensions and cell values can be mutated.

### get matrix cell

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_get_cell`.


Returns the cell value at the specified dimensions in the given matrix.

### set matrix cell

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_set_cell`.


Changes the cell value at the specified dimensions in the given matrix. The previous cell value at that position is removed.

### get matrix row

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_get_row`.


Returns the row of the given row index in the given matrix.

### get matrix column

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_get_column`.


Returns the column of the given column index in the given matrix.

### get matrix dimensions

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_get_dims`.


Returns the dimensions of the given matrix as a list. The length of the list is equal to the number of dimensions in the matrix, and each element in the list is equal to the size of that dimension.

### matrix +

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_add`.


Returns the result of adding two matrices together. The two matrices must have equal dimensions.

### matrix -

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_subtract`.


Returns the result of subtracting one matrix from another matrix. The two matrices must have equal dimensions.

### matrix *

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_multiply`.


Returns the result of multiplying either two matrices together or a matrix with a scalar. In the case of two matrices, they must have matching inner dimensions (e.g. the column of the first matrix must equal the row of the second matrix).

### matrix ^

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_power`.


Returns the result of raising a matrix to the power of a scalar. The matrix must be a square matrix and the scalar must be nonnegative.

### matrix inverse

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_operations`.


Returns the inverse of the given matrix.

### matrix transpose

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_transpose`.


Returns the transpose of the given matrix.

### matrix rotate left

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_rotate_left`.


Returns the left rotation of the matrix (90 degrees counterclockwise).

### matrix rotate right

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_rotate_right`.


Returns the right rotation of the matrix (90 degrees clockwise).

### is a matrix?

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `matrices_is_matrix`.


Returns true if the given input is a matrix, and false otherwise.
