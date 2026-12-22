# MIT App Inventor List Blocks

> Source: <https://ai2a.appinventor.mit.edu/reference/blocks/lists.html>

> **DSL syntax:** Each block section below shows its `.ai2` DSL equivalent. Blocks marked "Not modeled natively" can be written with the `raw_xml """..."""` escape hatch; see [DSL_GUIDE.md](../../DSL_GUIDE.md).

- [create empty list](#emptylist)
- [make a list](#makealist)
- [add items to list](#additems)
- [is in list](#inlist)
- [length of list](#lengthoflist)
- [is list empty](#islistempty)
- [pick a random item](#pickrandomitem)
- [index in list](#indexinlist)
- [select list item](#selectlistitem)
- [insert list item](#insert)
- [replace list item](#replace)
- [remove list item](#removeitem)
- [append to list](#append)
- [copy list](#copy)
- [is a list?](#isalist)
- [reverse list](#reverse)
- [list to csv row](#listtocsvrow)
- [list to csv table](#listtocsvtable)
- [list from csv row](#listfromcsvrow)
- [list from csv table](#listfromcsvtable)
- [lookup in pairs](#lookupinpairs)
- [join with separator](#joinwithseparator)
- [make new mapped list](#mapnondest)
- [make new filtered list](#filter)
- [reduce list to a single value](#reduce)
- [sort list in ascending order](#sort)
- [sort list with a specified comparator](#sortwithcomparator)
- [sort list with proxy values](#sortwithkey)
- [minimum value in list](#minnumber)
- [maximum value in list](#maximum)
- [all but first](#butfirst)
- [all but last](#butlast)
- [list slices](#slices)

*Need additional help understanding lists? Check out [making lists](https://ai2a.appinventor.mit.edu/reference/concepts/lists.html) on the Concepts page.*

### create empty list

**DSL syntax:** `[]` (emits `lists_create_with` with `items="0"`)


Creates an empty list with no elements.

### make a list

**DSL syntax:** `[a, b, c]` (emits `lists_create_with` with `items="N"` and `ADD0`...)


Creates a list from the given blocks. If you don’t supply any arguments, this creates an empty list, which you can add elements to later. This block is a [mutator](https://ai2a.appinventor.mit.edu/reference/concepts/mutators.html). Clicking the blue plus sign will allow you to add additional items to your list.

### add items to list

**DSL syntax:** `addItems(list, item1, ...)` (statement; emits `lists_add_items`, `items=N`)


Adds the given items to the end of the list. The difference between this and append to list is that append to list takes the items to be appended as a single list while add items to list takes the items as individual arguments. This block is a [mutator](https://ai2a.appinventor.mit.edu/reference/concepts/mutators.html).

### is in list

**DSL syntax:** `isInList(item, list)` (emits `lists_is_in`)


If thing is one of the elements of the list, returns true; otherwise, returns false. Note that if a list contains sublists, the members of the sublists are not themselves members of the list. For example, the members of the list (1 2 (3 4)) are 1, 2, and the list (3 4); 3 and 4 are not themselves members of the list.

### length of list

**DSL syntax:** `length(list)` (emits `lists_length` for list-typed arguments; alias `listLength(list)`)


Returns the number of items in the list.

### is list empty

**DSL syntax:** `isEmpty(list)` (emits `lists_is_empty` for list-typed arguments; alias `listIsEmpty(list)`)


If list has no items, returns true; otherwise, returns false.

### pick a random item

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_pick_random_item`.


Picks an item at random from the list.

### index in list

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_position_in`.


Returns the position of the thing in the list. If not in the list, returns 0.

### select list item

**DSL syntax:** `list[i]` (postfix indexing; 1-based; literal indices below 1 are rejected; emits `lists_select_item`)


Selects the item at the given index in the given list. The first list item is at index 1.

### insert list item

**DSL syntax:** `insertItem(list, index, item)` (statement; 1-based index guard)


Inserts an item into the list at the given position.

### replace list item

**DSL syntax:** `replaceItem(list, index, item)` (statement; 1-based index guard)


Inserts *replacement* into the given list at position index. The previous item at that position is removed.

### remove list item

**DSL syntax:** `removeItem(list, index)` (statement; 1-based index guard)


Removes the item at the given position.

### append to list

**DSL syntax:** `appendList(list0, list1)` (statement; emits `lists_append_list`)


Adds the items in the second list to the end of the first list.

### copy list

**DSL syntax:** `copyList(list)` (emits `lists_copy`)


Makes a copy of a list, including copying all sublists.

### is a list?

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_is_list`.


If *thing* is a list, returns true; otherwise, returns false.

### reverse list

**DSL syntax:** `reverse(list)` (emits `lists_reverse` for list-typed arguments)


Returns a copy of the list with items in the reverse order. For example reverse([1,2,3]) returns [3,2,1]

### list to csv row

**DSL syntax:** `listToCsvRow(list)` (alias `toCsvRow(list)`; emits `lists_to_csv_row`)


Interprets the list as a row of a table and returns a CSV (comma-separated value) text representing the row. Each item in the row list is considered to be a field, and is quoted with double-quotes in the resulting CSV text. Items are separated by commas. For example, converting the list (a b c d) to a CSV row produces (“a”, “b”, “c”, “d”). The returned row text does not have a line separator at the end.

### list to csv table

**DSL syntax:** `listToCsvTable(list)` (alias `toCsvTable(list)`; emits `lists_to_csv_table`)


Interprets the list as a table in row-major format and returns a CSV (comma-separated value) text representing the table. Each item in the list should itself be a list representing a row of the CSV table. Each item in the row list is considered to be a field, and is quoted with double-quotes in the resulting CSV text. In the returned text, items in rows are separated by commas and rows are separated by CRLF (\r\n).

### list from csv row

**DSL syntax:** `listFromCsvRow(text)` (alias `fromCsvRow(text)`; emits `lists_from_csv_row`)


Parses a text as a CSV (comma-separated value) formatted row to produce a list of fields. For example, converting (“a”, “b”, “c”, “d”) to a list produces (a b c d).

### list from csv table

**DSL syntax:** `listFromCsvTable(text)` (alias `fromCsvTable(text)`; emits `lists_from_csv_table`)


Parses a text as a CSV (comma-separated value) formatted table to produce a list of rows, each of which is a list of fields. Rows can be separated by newlines (\n) or CRLF (\r\n).

### lookup in pairs

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_lookup_in_pairs`.


Used for looking up information in a dictionary-like structure represented as a list. This operation takes three inputs, a *key*, a list *pairs*, and a *notFound* result, which by default, is set to “not found”. Here *pairs* must be a list of pairs, that is, a list where each element is itself a list of two elements. `Lookup in pairs` finds the first pair in the list whose first element is the *key*, and returns the second element. For example, if the list is ((a apple) (d dragon) (b boxcar) (cat 100)) then looking up ‘b’ will return ‘boxcar’. If there is no such pair in the list, then the `lookup in pairs` will return the *notFound* parameter. If *pairs* is not a list of pairs, then the operation will signal an error.

### join with separator

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_join_with_separator`.


Joins all elements in the specified list by the specified separator, producing text as a result.

### make new mapped list

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_map`.


Creates a new list from mapping each item in the input list to a new value using the provided expression. The body is an expression that manipulates each item in the list. Use the given variable name, item, to refer to the current list item.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the map block.

### make new filtered list

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_filter`.


Create a new list from keeping each item in the input list satisfying the test. The body is a boolean expression that checks if an item passes the test. If the body returns true, then the item is added to the new filtered list. Use the given variable name, item, to refer to the current list item.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the filter block.

### reduce list to a single value

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_reduce`.


Returns an accumulated value by reducing the input list. If the input list is empty, then initialAnswer is returned. Otherwise, answerSoFar is initialized to initialAnswer. The body block will be evaluated using the accumulated answerSoFar and each item in the input list.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the reduce block.

### sort list in ascending order

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_sort`.


Create a new list from sorting the input list in ascending order. This is a generic sorting procedure that works on lists of any type. It groups items of the same type together, and then sorts accordingly within the same type group. The current order of the types is booleans, numbers, strings, lists and then components. For booleans, false is defined as less than true. Components are first compared with their class names. If they are instances of the same class, their hashcodes are used for comparison.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the sort block.

### sort list with a specified comparator

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_sort_comparator`.


Create a new list from sorting the input list in an order specified by the body of the block. The body of this block is a boolean expression involving item1 and item2 and returns true or false. If the body returns true, then item1 is merged prior to item2 in sorting. If the body returns false, then item2 is merged prior to item1 in sorting. Use the given variable names, item1 and item2, to refer to the two current list items that are being compared.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the sort with comparator block.

### sort list with key

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_sort_key`.


Create a new list from sorting the input list with the keys in ascending order. The keys are proxy values generated from each item in the list by the body of this block.

[Here](https://ai2a.appinventor.mit.edu/reference/concepts/pholo.html) is a tutorial on how to use the sort with key block.

### minimum value in list

**DSL syntax:** `min(listExpr)` for a list-typed argument (emits `math_on_list2` `OP="MIN"`), or use `raw_xml` with `lists_minimum_value`.


Return the minimum number in the input list.

### maximum value in list

**DSL syntax:** `max(listExpr)` for a list-typed argument (emits `math_on_list2` `OP="MAX"`), or use `raw_xml` with `lists_maximum_value`.


Return the maximum number in the input list.

### all but first

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_but_first`.


Return a list without the first item in the input list.

### all but last

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_but_last`.


Return a list without the last item in the input list.

### list slices

**DSL syntax:** Not modeled natively in the `.ai2` DSL; use the `raw_xml` escape hatch with block type `lists_slice`.


Return a list from slicing the input list at the two given index. The returned list contains items of the input list that starts from index1 up to but not including index2.
