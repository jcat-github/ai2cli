# Storage

> Source: <https://ai2a.appinventor.mit.edu/reference/components/storage.html>

[« Back to index](index.md)

Table of Contents:

- [CloudDB](#CloudDB)
- [DataFile](#DataFile)
- [File](#File)
- [Spreadsheet](#Spreadsheet)
- [TinyDB](#TinyDB)
- [TinyWebDB](#TinyWebDB)

## CloudDB

The `CloudDB` component is a Non-visible component that allows you to store data on a Internet connected database server (using Redis software). This allows the users of your App to share data with each other. By default data will be stored in a server maintained by MIT, however you can setup and run your own server. Set the [`RedisServer`](#CloudDB.RedisServer) property and [`RedisPort`](#CloudDB.RedisPort) property to access your own server.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
CloudDB(
  Name: "CloudDB1",
  DefaultRedisServer: "",
  ProjectID: "",
  RedisPort: 6381,
  RedisServer: "DEFAULT",
  Token: "",
  UseSSL: true,
)
```

Property get/set in blocks (for example `ProjectID`; block properties are validated against the descriptor):

```ai2
value = CloudDB1.ProjectID    // getter
```

Events:

```ai2
when CloudDB1.CloudDBError(message) { /* ... */ }
when CloudDB1.DataChanged(tag, value) { /* ... */ }
when CloudDB1.FirstRemoved(value) { /* ... */ }
when CloudDB1.GotValue(tag, value) { /* ... */ }
when CloudDB1.TagList(value) { /* ... */ }
when CloudDB1.UpdateDone(tag, operation) { /* ... */ }
```

Methods:

```ai2
call CloudDB1.AppendValueToList(tag,itemToAdd)
call CloudDB1.ClearTag(tag)
result = call CloudDB1.CloudConnected()
call CloudDB1.GetTagList()
call CloudDB1.GetValue(tag,valueIfTagNotThere)
call CloudDB1.RemoveFirstFromList(tag)
call CloudDB1.StoreValue(tag,valueToStore)
```

### Properties

- **ProjectID (text ro)**: Gets the ProjectID for this CloudDB project.
- **RedisPort (number ro)**: The Redis Server port to use. Defaults to 6381
- **RedisServer (text ro)**: The Redis Server to use to store data. A setting of “DEFAULT” means that the MIT server will be used.
- **Token (text ro do)**: This field contains the authentication token used to login to the backed Redis server. For the “DEFAULT” server, do not edit this value, the system will fill it in for you. A system administrator may also provide a special value to you which can be used to share data between multiple projects from multiple people. If using your own Redis server, set a password in the server’s config and enter it here.
- **UseSSL (boolean ro do)**: Set to true to use SSL to talk to CloudDB/Redis server. This should be set to True for the “DEFAULT” server.

### Events

- **CloudDBError(message)**: Indicates that an error occurred while communicating with the CloudDB Redis server.
- **DataChanged(tag,value)**: Indicates that the data in the CloudDB project has changed. Launches an event with the `tag` that has been updated and the `value` it now has.
- **FirstRemoved(value)**: Event triggered by the [`RemoveFirstFromList`](#CloudDB.RemoveFirstFromList) function. The argument `value` is the object that was the first in the list, and which is now removed.
- **GotValue(tag,value)**: Indicates that a [`GetValue`](#CloudDB.GetValue) request has succeeded.
- **TagList(value)**: Event triggered when we have received the list of known tags. Run in response to a call to the [`GetTagList`](#CloudDB.GetTagList) function.
- **UpdateDone(tag,operation)**: Indicates that operations that store data to CloudDB have completed.

### Methods

- **AppendValueToList(tag,itemToAdd) (method)**: Append a value to the end of a list atomically. If two devices use this function simultaneously, both will be appended and no data lost.
- **ClearTag(tag) (method)**: Remove the tag from CloudDB.
- **CloudConnected() (method returns boolean)**: Returns `true` if we are on the network and will likely be able to connect to the `CloudDB` server.
- **GetTagList() (method)**: Asks `CloudDB` to retrieve all the tags belonging to this project. The resulting list is returned in the event [`TagList`](#CloudDB.TagList) .
- **GetValue(tag,valueIfTagNotThere) (method)**: `GetValue` asks `CloudDB` to get the value stored under the given tag. It will pass the result to the [`GotValue`](#CloudDB.GotValue) will be given.
- **RemoveFirstFromList(tag) (method)**: Obtain the first element of a list and atomically remove it. If two devices use this function simultaneously, one will get the first element and the the other will get the second element, or an error if there is no available element. When the element is available, the [`FirstRemoved`](#CloudDB.FirstRemoved) event will be triggered.
- **StoreValue(tag,valueToStore) (method)**: Asks `CloudDB` to store the given `value` under the given `tag` .

## DataFile

Component that allows reading CSV and JSON data. The DataFile contains functionality relevant to accessing CSV or JSON parsed data in the form of rows or columns. Can be used together with the ChartData2D component to import data directly from a file to the Chart. The component may also be dragged and dropped on a Chart after a file has been selected and parsed successfully to create ChartData components automatically from the file onto the Chart.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
DataFile(
  Name: "DataFile1",
  DefaultScope: "App",
  SourceFile: "",
)
```

Property get/set in blocks (for example `ColumnNames`; block properties are validated against the descriptor):

```ai2
value = DataFile1.ColumnNames    // getter
```

Methods:

```ai2
call DataFile1.ReadFile(fileName)
```

### Properties

- **ColumnNames (list ro bo)**: Retrieve the column names of the currently loaded Source file. For CSV files, this will return a List of entries in the first row. For JSON files, this will return a List of keys in the JSON object.
- **Columns (list ro bo)**: Retrieve a List of columns of the currently loaded Source file.
- **DefaultScope (com google appinventor components common FileScopeEnum wo do)**: Specifies the default scope for files accessed using the File component. The App scope should work for most apps. Legacy mode can be used for apps that predate the newer constraints in Android on app file access.
- **Rows (list ro bo)**: Retrieve a List of rows of the currently loaded Source file.
- **SourceFile (text wo do)**: Sets the source file to parse data from, and then parses the file asynchronously. The results are stored in the [`Columns`](#DataFile.Columns) , [`Rows`](#DataFile.Rows) and [`ColumnNames`](#DataFile.ColumnNames) properties. The expected formatting of the file is either the CSV or JSON format.

### Events

None

### Methods

- **ReadFile(fileName) (method)**: Indicates source file to load data from. The expected format of the contents of the file are either CSV or JSON. Prefix the `fileName` with `/` to read from a specific file on the SD card (for example, `/myFile.txt` will read the file `/sdcard/myFile.txt` ). To read assets packaged with an application (also works for the Companion) start the `fileName` with `//` (two slashes). If a `fileName` does not start with a slash, it will be read from the application’s private storage (for packaged apps) and from `/sdcard/AppInventor/data` for the Companion.

## File

Non-visible component for storing and retrieving files. Use this component to write or read files on the device.

The exact location where external files are placed is a function of the value of the [`Scope`](#File.Scope) property, whether the app is running in the Companion or compiled, and which version of Android the app is running on.

Because newer versions of Android require files be stored in app-specific directories, the `DefaultScope` is set to `App`. If you are using an older version of Android and need access to the legacy public storage, change the `DefaultScope` property to `Legacy`. You can also change the `Scope` using the blocks.

Below we briefly describe each scope type:

- App: Files will be read from and written to app-specific storage on Android 2.2 and higher. On earlier versions of Android, files will be written to legacy storage.
- Asset: Files will be read from the app assets. It is an error to attempt to write to app assets as they are contained in read-only storage.
- Cache: Files will be read from and written to the app’s cache directory. Cache is useful for temporary files that can be recreated as it allows the user to clear temporary files to get back storage space.
- Legacy: Files will be read from and written to the file system using the App Inventor rules prior to release nb187. That is, file names starting with a single `/` will be read from and written to the root of the external storage directory, e.g., `/sdcard/`. Legacy functionality ***will not work*** on Android 11 or later.
- Private: Files will be read from and written to the app’s private directory. Use this scope to store information that shouldn’t be visible to other applications, such as file management apps.
- Shared: Files will be read from and written to the device’s shared media directories, such as `Pictures`.

Note 1: In Legacy mode, file names can take one of three forms:

- Private files have no leading `/` and are written to app private storage (e.g., “file.txt”)
- External files have a single leading `/` and are written to public storage (e.g., “/file.txt”)
- Bundled app assets have two leading `//` and can only be read (e.g., “//file.txt”)

Note 2: In all scopes, a file name beginning with two slashes (`//`) will be interpreted as an asset name.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
File(
  Name: "File1",
  DefaultScope: "App",
  ReadPermission: false,
  WritePermission: false,
)
```

Property get/set in blocks (for example `Scope`; block properties are validated against the descriptor):

```ai2
File1.Scope = "Updated"    // setter
value = File1.Scope    // getter
```

Events:

```ai2
when File1.AfterFileSaved(fileName) { /* ... */ }
when File1.GotText(text) { /* ... */ }
```

Methods:

```ai2
call File1.AppendToFile(text,fileName)
result = call File1.CopyFile(fromScope,fromFileName,toScope,toFileName)
call File1.Delete(fileName)
result = call File1.Exists(scope,path)
result = call File1.IsDirectory(scope,path)
result = call File1.ListDirectory(scope,directoryName)
result = call File1.MakeDirectory(scope,directoryName)
result = call File1.MakeFullPath(scope,path)
result = call File1.MoveFile(fromScope,fromFileName,toScope,toFileName)
call File1.ReadFrom(fileName)
result = call File1.RemoveDirectory(scope,directoryName,recursive)
call File1.SaveFile(text,fileName)
```

### Properties

- **DefaultScope (com google appinventor components common FileScopeEnum wo do)**: Specifies the default scope for files accessed using the File component. The App scope should work for most apps. Legacy mode can be used for apps that predate the newer constraints in Android on app file access.
- **ReadPermission (boolean wo do)**: A designer-only property that can be used to enable read access to file storage outside of the app-specific directories.
- **Scope (com google appinventor components common FileScopeEnum bo)**: Indicates the current scope for operations such as ReadFrom and SaveFile.
- **WritePermission (boolean wo do)**: A designer-only property that can be used to enable write access to file storage outside of the app-specific directories.

### Events

- **AfterFileSaved(fileName)**: Event indicating that the contents of the file have been written.
- **GotText(text)**: Event indicating that the contents from the file have been read.

### Methods

- **AppendToFile(text,fileName) (method)**: Appends text to the end of a file. Creates the file if it does not already exist. See the help text under [`SaveFile`](#File.SaveFile) for information about where files are written. On success, the [`AfterFileSaved`](#File.AfterFileSaved) event will run.
- **CopyFile(fromScope,fromFileName,toScope,toFileName) (method returns boolean)**: Copy the contents from the first file to the second file.
- **Delete(fileName) (method)**: Deletes a file from storage. Prefix the `fileName` with `/` to delete a specific file in the SD card (for example, `/myFile.txt` will delete the file `/sdcard/myFile.txt` ). If the `fileName` does not begin with a `/` , then the file located in the program’s private storage will be deleted. Starting the `fileName` with `//` is an error because asset files cannot be deleted.
- **Exists(scope,path) (method returns boolean)**: Tests whether the path exists in the given scope.
- **IsDirectory(scope,path) (method returns boolean)**: Tests whether the path named in the given scope is a directory.
- **ListDirectory(scope,directoryName) (method returns list)**: Get a list of files and directories in the given directory.
- **MakeDirectory(scope,directoryName) (method returns boolean)**: Create a new directory for storing files. The semantics of this method are such that it will return true if the directory exists at its completion. This can mean that the directory already existed prior to the call.
- **MakeFullPath(scope,path) (method returns text)**: Converts the scope and path into a single string for other components.
- **MoveFile(fromScope,fromFileName,toScope,toFileName) (method returns boolean)**: Move a file from one location to another.
- **ReadFrom(fileName) (method)**: Reads text from a file in storage. Prefix the `fileName` with `/` to read from a specific file on the SD card (for example, `/myFile.txt` will read the file `/sdcard/myFile.txt` ). To read assets packaged with an application (also works for the Companion) start the `fileName` with `//` (two slashes). If a `fileName` does not start with a slash, it will be read from the application’s private storage (for packaged apps) and from `/sdcard/AppInventor/data` for the Companion.
- **RemoveDirectory(scope,directoryName,recursive) (method returns boolean)**: Remove a directory from the file system. If recursive is true, then everything is removed. If recursive is false, only the directory is removed and only if it is empty.
- **SaveFile(text,fileName) (method)**: Saves text to a file. If the `fileName` begins with a slash ( `/` ) the file is written to the sdcard (for example, writing to `/myFile.txt` will write the file to `/sdcard/myFile.txt` ). If the `fileName` does not start with a slash, it will be written in the program’s private data directory where it will not be accessible to other programs on the phone. There is a special exception for the AI Companion where these files are written to `/sdcard/AppInventor/data` to facilitate debugging. Note that this block will overwrite a file if it already exists. If you want to add content to an existing file use the [`AppendToFile`](#File.AppendToFile) method.

## Spreadsheet

Spreadsheet is a non-visible component for storing and receiving data from a Google Sheets document using the Google Sheets API.

In order to utilize this component, one must first have a Google Developer Account. Then, one must create a new project under that Google Developer Account, enable the Google Sheets API on that project, and finally create a Service Account for the Sheets API.

Instructions on how to create the Service Account, as well as where to find other relevant information for using the Google Sheets Component, can be found [here](https://ai2a.appinventor.mit.edu/reference/other/googlesheets-api-setup.html).

Row and column numbers are 1-indexed.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Spreadsheet(
  Name: "Spreadsheet1",
  ApplicationName: "App Inventor",
  CredentialsJson: "",
  SpreadsheetID: "",
)
```

Property get/set in blocks (for example `CredentialsJson`; block properties are validated against the descriptor):

```ai2
Spreadsheet1.CredentialsJson = "Updated"    // setter
value = Spreadsheet1.CredentialsJson    // getter
```

Events:

```ai2
when Spreadsheet1.ErrorOccurred(errorMessage) { /* ... */ }
when Spreadsheet1.FinishedAddColumn(columnNumber) { /* ... */ }
when Spreadsheet1.FinishedAddRow(rowNumber) { /* ... */ }
when Spreadsheet1.FinishedAddSheet(sheetName) { /* ... */ }
when Spreadsheet1.FinishedClearRange { /* ... */ }
when Spreadsheet1.FinishedDeleteSheet(sheetName) { /* ... */ }
when Spreadsheet1.FinishedRemoveColumn { /* ... */ }
when Spreadsheet1.FinishedRemoveRow { /* ... */ }
when Spreadsheet1.FinishedWriteCell { /* ... */ }
when Spreadsheet1.FinishedWriteColumn { /* ... */ }
when Spreadsheet1.FinishedWriteRange { /* ... */ }
when Spreadsheet1.FinishedWriteRow { /* ... */ }
when Spreadsheet1.GotCellData(cellData) { /* ... */ }
when Spreadsheet1.GotColumnData(columnData) { /* ... */ }
when Spreadsheet1.GotFilterResult(returnRows, returnData) { /* ... */ }
when Spreadsheet1.GotRangeData(rangeData) { /* ... */ }
when Spreadsheet1.GotRowData(rowDataList) { /* ... */ }
when Spreadsheet1.GotSheetData(sheetData) { /* ... */ }
when Spreadsheet1.GotSheetList(sheetNames) { /* ... */ }
```

Methods:

```ai2
call Spreadsheet1.AddColumn(sheetName,data)
call Spreadsheet1.AddRow(sheetName,data)
call Spreadsheet1.AddSheet(sheetName)
call Spreadsheet1.ClearRange(sheetName,rangeReference)
call Spreadsheet1.DeleteSheet(sheetName)
result = call Spreadsheet1.GetCellReference(row,column)
result = call Spreadsheet1.GetRangeReference(row1,column1,row2,column2)
call Spreadsheet1.ListSheets()
call Spreadsheet1.ReadCell(sheetName,cellReference)
call Spreadsheet1.ReadColumn(sheetName,column)
call Spreadsheet1.ReadRange(sheetName,rangeReference)
call Spreadsheet1.ReadRow(sheetName,rowNumber)
call Spreadsheet1.ReadSheet(sheetName)
call Spreadsheet1.ReadWithExactFilter(sheetName,colID,value)
call Spreadsheet1.ReadWithPartialFilter(sheetName,colID,value)
call Spreadsheet1.RemoveColumn(sheetName,column)
call Spreadsheet1.RemoveRow(sheetName,rowNumber)
call Spreadsheet1.WriteCell(sheetName,cellReference,data)
call Spreadsheet1.WriteColumn(sheetName,column,data)
call Spreadsheet1.WriteRange(sheetName,rangeReference,data)
call Spreadsheet1.WriteRow(sheetName,rowNumber,data)
```

### Properties

- **ApplicationName (text do)**: The name of your application, used when making API calls.
- **CredentialsJson (text)**: The JSON File with credentials for the Service Account
- **SpreadsheetID (text)**: The ID for the Google Sheets file you want to edit. You can find the spreadsheetID in the URL of the Google Sheets file. Look for the part between ‘/d/’ and ‘/edit’ in the URL, e.g. in https://docs.google.com/spreadsheets/d/1234abcd/edit the ID is ‘1234abcd’.

### Events

- **ErrorOccurred(errorMessage)**: Triggered whenever an API call encounters an error. Details about the error are in `errorMessage` .
- **FinishedAddColumn(columnNumber)**: The callback event for the [`AddColumn`](#Spreadsheet.AddColumn) block, called once the values on the table have been updated. Additionally, this returns the column number for the new column.
- **FinishedAddRow(rowNumber)**: The callback event for the [`AddRow`](#Spreadsheet.AddRow) block, called once the values on the table have been updated. Additionally, this returns the row number for the new row.
- **FinishedAddSheet(sheetName)**: The callback event for the addSheet block, called once the values on the table have been updated.
- **FinishedClearRange()**: The callback event for the [`ClearRange`](#Spreadsheet.ClearRange) block, called once the values on the table have been updated.
- **FinishedDeleteSheet(sheetName)**: The callback event for the DeleteSheet block, called once the values on the table have been updated.
- **FinishedRemoveColumn()**: The callback event for the [`RemoveColumn`](#Spreadsheet.RemoveColumn) block, called once the values on the table have been updated.
- **FinishedRemoveRow()**: The callback event for the [`RemoveRow`](#Spreadsheet.RemoveRow) block, called once the values on the table have been updated.
- **FinishedWriteCell()**: The callback event for the [`WriteCell`](#Spreadsheet.WriteCell) block, called once the values on the table have been updated.
- **FinishedWriteColumn()**: The callback event for the [`WriteColumn`](#Spreadsheet.WriteColumn) block, called once the values on the table have been updated.
- **FinishedWriteRange()**: The callback event for the [`WriteRange`](#Spreadsheet.WriteRange) block, called once the values on the table have been updated.
- **FinishedWriteRow()**: The callback event for the [`WriteRow`](#Spreadsheet.WriteRow) block, called once the values on the table have been updated.
- **GotCellData(cellData)**: The callback event for the [`ReadCell`](#Spreadsheet.ReadCell) block. The `cellData` is the text value in the cell.
- **GotColumnData(columnData)**: The callback event for the [`ReadColumn`](#Spreadsheet.ReadColumn) block. The `columnData` is a list of text cell-values in order of increasing row number.
- **GotRangeData(rangeData)**: The callback event for the [`ReadRange`](#Spreadsheet.ReadRange) block. The `rangeData` is a list of rows, where the dimensions are the same as the rangeReference.
- **GotRowData(rowDataList)**: The callback event for the [`ReadRow`](#Spreadsheet.ReadRow) block. The `rowDataList` is a list of text cell-values in order of increasing column number.
- **GotSheetData(sheetData)**: The callback event for the [`ReadSheet`](#Spreadsheet.ReadSheet) block. The `sheetData` is a list of rows.
- **GotSheetList(sheetNames)**: The callback event for the ListSheets block, called once the list of sheets has been retrieved.

### Methods

- **AddColumn(sheetName,data) (method)**: Given a list of values as `data` , appends the values to the next empty column of the sheet. It will always start from the top row and continue downwards. Once complete, it triggers the [`FinishedAddColumn`](#Spreadsheet.FinishedAddColumn) callback event.
- **AddRow(sheetName,data) (method)**: Given a list of values as `data` , appends the values to the next empty row of the sheet. It will always start from the left most column and continue to the right. Once complete, it triggers the [`FinishedAddRow`](#Spreadsheet.FinishedAddRow) callback event. Additionally, this returns the row number for the new row.
- **AddSheet(sheetName) (method)**: Adds a new sheet inside the Spreadsheet.
- **ClearRange(sheetName,rangeReference) (method)**: Empties the cells in the given range. Once complete, this block triggers the [`FinishedClearRange`](#Spreadsheet.FinishedClearRange) callback event.
- **DeleteSheet(sheetName) (method)**: Deletes the specified sheet inside the Spreadsheet.
- **GetCellReference(row,column) (method returns text)**: Converts the integer representation of rows and columns to A1-Notation used in Google Sheets for a single cell. For example, row 1 and col 2 corresponds to the string "B1".
- **GetRangeReference(row1,column1,row2,column2) (method returns text)**: Converts the integer representation of rows and columns for the corners of the range to A1-Notation used in Google Sheets. For example, selecting the range from row 1, col 2 to row 3, col 4 corresponds to the string “B1:D3”.
- **ListSheets() (method)**: Lists the names of all sheets in the spreadsheet. Triggers the GotSheetList callback event with a list of sheet names.
- **ReadCell(sheetName,cellReference) (method)**: On the page with the provided sheetName, reads the cell at the given cellReference and triggers the [`GotCellData`](#Spreadsheet.GotCellData) callback event. The cellReference can be either a text block with A1-Notation, or the result of the [`GetCellReference`](#Spreadsheet.GetCellReference) block.
- **ReadColumn(sheetName,column) (method)**: On the page with the provided sheetName, reads the column at the given colNumber and triggers the [`GotColumnData`](#Spreadsheet.GotColumnData) callback event.
- **ReadRange(sheetName,rangeReference) (method)**: On the page with the provided sheetName, reads the cells at the given rangeReference and triggers the [`GotRangeData`](#Spreadsheet.GotRangeData) callback event. The rangeReference can be either a text block with A1-Notation, or the result of the [`GetRangeReference`](#Spreadsheet.GetRangeReference) block.
- **ReadRow(sheetName,rowNumber) (method)**: On the page with the provided sheetName, reads the row at the given rowNumber and triggers the [`GotRowData`](#Spreadsheet.GotRowData) callback event.
- **ReadSheet(sheetName) (method)**: Reads the **entire** Google Sheets document and triggers the [`GotSheetData`](#Spreadsheet.GotSheetData) callback event.
- **ReadWithExactFilter(sheetName,colID,value) (method)**: Filters a Google Sheet for rows where the given column number matches the provided value.
- **ReadWithPartialFilter(sheetName,colID,value) (method)**: Filters a Google Sheet for rows where the given column number contains the provided value string.
- **RemoveColumn(sheetName,column) (method)**: Deletes the column with the given column number from the table. This does not clear the column, but removes it entirely. The sheet’s grid id can be found at the end of the url of the Google Sheets document, right after the “gid=”. Once complete, it triggers the [`FinishedRemoveColumn`](#Spreadsheet.FinishedRemoveColumn) callback event.
- **RemoveRow(sheetName,rowNumber) (method)**: Deletes the row with the given row number (1-indexed) from the table. This does not clear the row, but removes it entirely. The sheet’s grid id can be found at the end of the url of the Google Sheets document, right after the “gid=”. Once complete, it triggers the [`FinishedRemoveRow`](#Spreadsheet.FinishedRemoveRow) callback event.
- **WriteCell(sheetName,cellReference,data) (method)**: Given text or a number as `data` , writes the value to the cell. It will override any existing data in the cell with the one provided. Once complete, it triggers the [`FinishedWriteCell`](#Spreadsheet.FinishedWriteCell) callback event.
- **WriteColumn(sheetName,column,data) (method)**: Given a list of values as `data` , writes the values to the column with the given column number, overriding existing values from top down. (Note: It will not erase the entire column.) Once complete, it triggers the [`FinishedWriteColumn`](#Spreadsheet.FinishedWriteColumn) callback event.
- **WriteRange(sheetName,rangeReference,data) (method)**: Given list of lists as `data` , writes the values to cells in the range. The number of rows and columns in the range must match the dimensions of your data. This method will override existing data in the range. Once complete, it triggers the [`FinishedWriteRange`](#Spreadsheet.FinishedWriteRange) callback event.
- **WriteRow(sheetName,rowNumber,data) (method)**: Given a list of values as `data` , writes the values to the row with the given row number, overriding existing values from left to right. (Note: It will not erase the entire row.) Once complete, it triggers the [`FinishedWriteRow`](#Spreadsheet.FinishedWriteRow) callback event.

## TinyDB

`TinyDB` is a non-visible component that stores data for an app.

Apps created with App Inventor are initialized each time they run. This means that if an app sets the value of a variable and the user then quits the app, the value of that variable will not be remembered the next time the app is run. In contrast, TinyDB is a persistent data store for the app. The data stored in a `TinyDB` will be available each time the app is run. An example might be a game that saves the high score and retrieves it each time the game is played.

Data items consist of tags and values. To store a data item, you specify the tag it should be stored under. The tag must be a text block, giving the data a name. Subsequently, you can retrieve the data that was stored under a given tag.

You cannot use the `TinyDB` to pass data between two different apps on the phone, although you can use the `TinyDB` to share data between the different screens of a multi-screen app.

When you are developing apps using the AI Companion, all the apps using that Companion will share the same `TinyDB`. That sharing will disappear once the apps are packaged and installed on the phone. During development you should be careful to clear the Companion app’s data each time you start working on a new app.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TinyDB(
  Name: "TinyDB1",
  Namespace: "TinyDB1",
)
```

Property get/set in blocks (for example `Namespace`; block properties are validated against the descriptor):

```ai2
TinyDB1.Namespace = "Updated"    // setter
value = TinyDB1.Namespace    // getter
```

Methods:

```ai2
call TinyDB1.ClearAll()
call TinyDB1.ClearTag(tag)
result = call TinyDB1.GetEntries()
result = call TinyDB1.GetTags()
result = call TinyDB1.GetValue(tag,valueIfTagNotThere)
call TinyDB1.StoreValue(tag,valueToStore)
```

### Properties

- **Namespace (text)**: Namespace for storing data.

### Events

None

### Methods

- **ClearAll() (method)**: Clear the entire data store.
- **ClearTag(tag) (method)**: Clear the entry with the given `tag` .
- **GetEntries() (method returns dictionary)**: Method to get all data in form of Dictionary
- **GetTags() (method returns any)**: Return a list of all the tags in the data store.
- **GetValue(tag,valueIfTagNotThere) (method returns any)**: Retrieve the value stored under the given `tag` . If there’s no such tag, then return `valueIfTagNotThere` .
- **StoreValue(tag,valueToStore) (method)**: Store the given `valueToStore` under the given `tag` . The storage persists on the phone when the app is restarted.

## TinyWebDB

The `TinyWebDB` component communicates with a Web service to store and retrieve information. Although this component is usable, it is very limited and meant primarily as a demonstration for people who would like to create their own components that talk to the Web. The accompanying Web service is at (http://tinywebdb.appinventor.mit.edu). The component has methods to [store a value](#TinyWebDB.StoreValue) under a tag and to [retrieve the value](#TinyWebDB.GetValue) associated with the tag. The interpretation of what “store” and “retrieve” means is up to the Web service. In this implementation, all tags and values are strings (text). This restriction may be relaxed in future versions.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TinyWebDB(
  Name: "TinyWebDB1",
  ServiceURL: "http://tinywebdb.appinventor.mit.edu",
)
```

Property get/set in blocks (for example `ServiceURL`; block properties are validated against the descriptor):

```ai2
TinyWebDB1.ServiceURL = "Updated"    // setter
value = TinyWebDB1.ServiceURL    // getter
```

Events:

```ai2
when TinyWebDB1.GotValue(tagFromWebDB, valueFromWebDB) { /* ... */ }
when TinyWebDB1.ValueStored { /* ... */ }
when TinyWebDB1.WebServiceError(message) { /* ... */ }
```

Methods:

```ai2
call TinyWebDB1.GetValue(tag)
call TinyWebDB1.StoreValue(tag,valueToStore)
```

### Properties

- **ServiceURL (text)**: Specifies the URL of the Web service. The default value is the demo service running on App Engine.

### Events

- **GotValue(tagFromWebDB,valueFromWebDB)**: Indicates that a [`GetValue`](#TinyWebDB.GetValue) server request has succeeded.
- **ValueStored()**: Event indicating that a [`StoreValue`](#TinyWebDB.StoreValue) server request has succeeded.
- **WebServiceError(message)**: Indicates that the communication with the Web service signaled an error.

### Methods

- **GetValue(tag) (method)**: `GetValue` asks the Web service to get the value stored under the given `tag` . It is up to the Web service what to return if there is no value stored under the `tag` . This component just accepts whatever is returned. The [`GotValue`](#TinyWebDB.GotValue) event will be run on completion.
- **StoreValue(tag,valueToStore) (method)**: Sends a request to the Web service to store the given `valueToStore` under the given `tag` . The [`ValueStored`](#TinyWebDB.ValueStored) event will be run on completion.
