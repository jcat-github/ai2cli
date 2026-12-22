# Charts

> Source: <https://ai2a.appinventor.mit.edu/reference/components/charts.html>

[« Back to index](index.md)

Table of Contents:

- [Chart](#Chart)
- [ChartData2D](#ChartData2D)
- [Trendline](#Trendline)

## Chart

The Chart component plots data originating from it’s attached Data components. Five different Chart types are available, including Line, Area, Scatter, Bar and Pie, which can be changed by the [`Type`](#Chart.Type) property. The Chart component itself has various other properties that change the appearance of the Chart, such as {[`Description`](#Chart.Description), [`GridEnabled`](#Chart.GridEnabled),

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Chart(
  Name: "Chart1",
  AxesTextColor: #00000000,
  BackgroundColor: #00000000,
  Description: "",
  GridEnabled: true,
  LabelsFromString: "",
  Left: 0,
  LegendEnabled: true,
  PieRadius: 100,
  Top: 0,
  Type: 0,
  ValueFormat: "",
  Visible: true,
  XFromZero: false,
  YFromZero: false,
)
```

Property get/set in blocks (for example `AxesTextColor`; block properties are validated against the descriptor):

```ai2
Chart1.AxesTextColor = 42    // setter
value = Chart1.AxesTextColor    // getter
```

Events:

```ai2
when Chart1.EntryClick(series, x, y) { /* ... */ }
```

Methods:

```ai2
call Chart1.ExtendDomainToInclude(x)
call Chart1.ExtendRangeToInclude(y)
call Chart1.ResetAxes()
call Chart1.SetDomain(minimum,maximum)
call Chart1.SetRange(minimum,maximum)
```

### Properties

- **AxesTextColor (color)**: Specifies the chart’s axes text color as an alpha-red-green-blue integer.
- **BackgroundColor (color)**: Specifies the chart’s background color as an alpha-red-green-blue integer.
- **Description (text)**: Specifies the text displayed by the description label inside the Chart. Specifying an empty string (“”) will not display any label.
- **GridEnabled (boolean)**: Changes the visibility of the Chart’s grid, if the Chart Type is set to a Chart with an Axis (applies for Area, Bar, Line, Scatter Chart types).
- **Height (number bo)**: Specifies the `Chart` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Chart` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Labels (list bo)**: Changes the Chart’s X axis labels to the specified List, if the Chart’s Type is set to a Chart with an Axis. The first entry of the List corresponds to the minimum x value of the data, the second to the min x value + 1, and so on. If a label is not specified for an x value, a default value is used (the x value of the axis tick at that location).
- **LabelsFromString (text wo do)**: Specifies the labels to set to the Chart’s X Axis, provided the current view is a Chart with an X Axis. The labels are specified as a single comma-separated values String (meaning each value is separated by a comma). See [`Labels`](#Chart.Labels) for more details on how the Labels are applied to the Chart.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **LegendEnabled (boolean)**: Changes the visibility of the Chart’s Legend.
- **PieRadius (number wo do)**: Sets the Pie Radius of the Chart. If the current type is not the Pie Chart, the value has no effect.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Type (com google appinventor components common ChartTypeEnum ro)**: Specifies the type of the Chart, which determines how to visualize the data.
- **ValueFormat (number do)**: Specifies the format for X axis labels and point values.
- **Visible (boolean)**: Specifies whether the `Chart` should be visible on the screen. Value is `true` if the `Chart` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Chart` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Chart` as a percentage of the [`Screen`’s `Width`](userinterface.md) .
- **XFromZero (boolean)**: Determines whether the X axis origin is set at 0 or the minimum X value across all data series.
- **YFromZero (boolean)**: Determines whether the Y axis origin is set at 0 or the minimum y value across all data series.

### Events

- **EntryClick(series,x,y)**: Indicates that the user clicked on a data entry in the `Chart` . The specific series, along with its x and y values, are reported.

### Methods

- **ExtendDomainToInclude(x) (method)**: Extends the domain of the chart to include the provided x value. If x is already within the bounds of the domain, this method has no effect.
- **ExtendRangeToInclude(y) (method)**: Extends the range of the chart to include the provided y value. If y is already within the bounds of the range, this method has no effect.
- **ResetAxes() (method)**: Resets the axes of the chart to their original bounds.
- **SetDomain(minimum,maximum) (method)**: Sets the minimum and maximum for the domain of the X axis.
- **SetRange(minimum,maximum) (method)**: Sets the minimum and maximum for the range of the Y axis.

## ChartData2D

A ChartData2D component represents a single two-dimensional Data Series in the Chart component, for example, a single Line in the case of a Line Chart, or a single Bar in the case of a Bar Chart. The Data component is responsible for handling all the data of the Chart. The entries of the Data component correspond of an x and a y value. The component is attached directly to a Chart component by dragging it onto the Chart.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ChartData2D(
  Name: "ChartData2D1",
  Color: #FF000000,
  DataFileXColumn: "",
  DataFileYColumn: "",
  DataLabelColor: #FF000000,
  DataSourceKey: "",
  ElementsFromPairs: "",
  Label: "",
  LineType: 0,
  PointShape: 0,
  Source: "",
  SpreadsheetUseHeaders: true,
  SpreadsheetXColumn: "",
  SpreadsheetYColumn: "",
  WebXColumn: "",
  WebYColumn: "",
)
```

Property get/set in blocks (for example `Color`; block properties are validated against the descriptor):

```ai2
ChartData2D1.Color = 42    // setter
value = ChartData2D1.Color    // getter
```

Events:

```ai2
when ChartData2D1.EntryClick(x, y) { /* ... */ }
```

Methods:

```ai2
call ChartData2D1.AddEntry(x,y)
call ChartData2D1.ChangeDataSource(source,keyValue)
call ChartData2D1.Clear()
result = call ChartData2D1.DoesEntryExist(x,y)
call ChartData2D1.DrawLineOfBestFit(xList,yList)
result = call ChartData2D1.GetAllEntries()
result = call ChartData2D1.GetEntriesWithXValue(x)
result = call ChartData2D1.GetEntriesWithYValue(y)
call ChartData2D1.HighlightDataPoints(dataPoints,color)
call ChartData2D1.ImportFromCloudDB(cloudDB,tag)
call ChartData2D1.ImportFromDataFile(dataFile,xValueColumn,yValueColumn)
call ChartData2D1.ImportFromList(list)
call ChartData2D1.ImportFromSpreadsheet(spreadsheet,xColumn,yColumn,useHeaders)
call ChartData2D1.ImportFromTinyDB(tinyDB,tag)
call ChartData2D1.ImportFromWeb(web,xValueColumn,yValueColumn)
call ChartData2D1.RemoveDataSource()
call ChartData2D1.RemoveEntry(x,y)
```

### Properties

- **Color (color)**: Specifies the data series color as an alpha-red-green-blue integer.
- **Colors (list bo)**: Specifies the data series colors as a list of alpha-red-green-blue integers. If there is more data than there are colors, the colors will be alternated in order. E.g. if there are two colors Red and Blue, the colors will be applied in the order: Red, Blue, Red, Blue, …
- **DataFileXColumn (text wo do)**: Value used when importing data from a DataFile component [`Source`](#ChartData2D.Source) . The value represents the column to use from the DataFile for the x entries of the Data Series. For instance, if a column’s first value is “Time”, and a column value of “Time” is specified, that column will be used for the x values. If a value here is not specified, default values for the x values will be generated instead.
- **DataFileYColumn (text wo do)**: Value used when importing data from a DataFile component [`Source`](#ChartData2D.Source) . The value represents the column to use from the DataFile for the y entries of the Data Series. For instance, if a column’s first value is “Temperature”, and a column value of “Temperature” is specified, that column will be used for the y values. If a value here is not specified, default values for the y values will be generated instead.
- **DataLabelColor (color)**: Specifies the data points label color as an alpha-red-green-blue integer.
- **DataSourceKey (text wo do)**: Sets the Data Source key identifier for the value to import from the attached Data Source. An example is the tag of the TinyDB component, which identifies the value. The property is a Designer-only property, and should be changed after setting the Source component of the Chart Data component. A complete list of applicable values for each compatible source is as follows: - For TinyDB and CloudDB, this is the tag value. - For the AccelerometerSensor, the value should be one of the following: X Y or Z - For the GyroscopeSensor, the value should be one of the following: X Y or Z - For the LocationSensor, the value should be one of the following: latitude, longitude, altitude or speed - For the OrientationSensor, the value should be one of the following: pitch, azimuth or roll - For the Pedometer, the value should be one of the following: WalkSteps, SimpleSteps or Distance - For the ProximitySensor, the value should be distance. - For the BluetoothClient, the value represents the prefix to remove from the value. For instance, if values come in the format “t:12”, the prefix can be specified as “t:”, and the prefix will then be removed from the data. No value can be specified if purely numerical values are returned.
- **ElementsFromPairs (text wo do)**: Comma separated list of Elements to use for the data series. Values are formatted as follows: x1,y1,x2,y2,x3,y3. Values are taken in pairs, and an entry is formed from the x and y values.
- **Label (text)**: Specifies the text for the data series label.
- **LineType (com google appinventor components common LineTypeEnum wo do)**: Changes the Line Type of the Data Series, provided that the Data component is attached to a Chart that has the type set to a line-based Chart(applies to area and line Chart types). Valid types include linear, curved or stepped.
- **PointShape (com google appinventor components common PointStyleEnum wo do)**: Changes the Point Shape of the Data Series, provided that the Data component is attached to a Chart that has the type set to the Scatter Chart. Valid types include circle, square, triangle, cross, x.
- **Source (component wo do)**: Sets the Source to use for the Data component. Valid choices include AccelerometerSensor, BluetoothClient, CloudDB, DataFile, GyroscopeSensor, LocationSesnro, OrientationSensor, Pedometer, ProximitySensor TinyDB and Web components. The Source value also requires valid DataSourceValue, WebColumn or DataFileColumn properties, depending on the type of the Source attached (the required properties show up in the Properties menu after the Source is changed). If the data identified by the [`DataSourceKey`](#ChartData2D.DataSourceKey) is updated in the attached Data Source component, then the data is also updated in the Chart Data component.
- **SpreadsheetUseHeaders (boolean wo do)**: If checked, the first row of the spreadsheet will be used to interpret the x and y column values. Otherwise, the x and y columns should be a column reference, such as A or B.
- **SpreadsheetXColumn (text wo do)**: Sets the column to parse from the attached Spreadsheet component for the x values. If a column is not specified, default values for the x values will be generated instead.
- **SpreadsheetYColumn (text wo do)**: Sets the column to parse from the attached Spreadsheet component for the y values. If a column is not specified, default values for the y values will be generated instead.
- **WebXColumn (text wo do)**: Value used when importing data from a Web component Source. The value represents the column to use from the Web for the x entries of the Data Series. For instance, if the contents of the Web are retrieved in JSON format, and an array with the “Time” tag exists, the “Time” column value can be specified to use that array.
- **WebYColumn (text wo do)**: Value used when importing data from a Web component Source. The value represents the column to use from the Web for the y entries of the Data Series. For instance, if the contents of the Web are retrieved in JSON format, and an array with the “Temperature” tag exists, the “Temperature” column value can be specified to use that array.

### Events

- **EntryClick(x,y)**: Indicates that the user tapped on a data point in the chart. The x and y values of the tapped entry are reported.

### Methods

- **AddEntry(x,y) (method)**: Adds an entry with the specified x and y value. Values can be specified as text, or as numbers. For Line, Scatter, Area and Bar Charts, both values should represent a number. For Bar charts, the x value is rounded to the nearest integer. For Pie Charts, the x value is a text value.
- **ChangeDataSource(source,keyValue) (method)**: Changes the Data Source of the component to the specified component Source with the specified key value. See the [`Source`](#ChartData2D.Source) property for applicable components. See the [`DataSourceKey`](#ChartData2D.DataSourceKey) property for the interpretation of the keyValue. In the case of the DataFile and Web components, the keyValue is expected to be a CSV formatted string, where the first value corresponds to the x column, and the second value corresponds to the y value.
- **Clear() (method)**: Removes all the entries from the Data Series.
- **DoesEntryExist(x,y) (method returns boolean)**: Returns a boolean value specifying whether an entry with the specified x and y values exists. The boolean value of true is returned if the value exists, and a false value otherwise. See [`AddEntry`](#ChartData2D.AddEntry) for an explanation of the valid entry values.
- **GetAllEntries() (method returns list)**: Returns all entries of the data series. The returned value is a list, where each element of the list is a list containing the values of the entry in order.
- **GetEntriesWithXValue(x) (method returns list)**: Returns all entries of the data series matching the specified x value. For a description of the format of the returned List, see [`GetAllEntries`](#ChartData2D.GetAllEntries)
- **GetEntriesWithYValue(y) (method returns list)**: Returns all entries of the data series matching the specified y value. For a description of the format of the returned List, see [`GetAllEntries`](#ChartData2D.GetAllEntries)
- **HighlightDataPoints(dataPoints,color) (method)**: Highlights all given data points on the Chart in the color of choice.
- **ImportFromCloudDB(cloudDB,tag) (method)**: Imports data from the specified CloudDB component by taking the value identified by the specified tag value. The expected CloudDB value is a list formatted in the same way as described in [`ImportFromList`](#ChartData2D.ImportFromList). Does not overwrite any data.
- **ImportFromDataFile(dataFile,xValueColumn,yValueColumn) (method)**: Imports data from the specified DataFile component by taking the specified x column for the x values, and the specified y column for the y values. The DataFile’s source file is expected to be either a CSV or a JSON file. Passing in empty text for any of the column parameters will result in the usage of default values which are the indices of the entries. For the first entry, the default value would be the 1, for the second it would be 2, and so on.
- **ImportFromList(list) (method)**: Imports the data from the specified list parameter to the data series. The list is expected to contain element which are also lists. Each list element is expected to have 2 values, the first one being the x value, and the second one being the y value. Invalid list entries are simply skipped. Existing data are not cleared.
- **ImportFromSpreadsheet(spreadsheet,xColumn,yColumn,useHeaders) (method)**: Imports data from the specified Spreadsheet component by taking the specified x column for the x values, and the specified y column for the y values. Prior to calling this function, the Spreadsheet component’s ReadSheet method has to be called to load the data. The usage of the GotSheet event in the Spreadsheet component is unnecessary. Empty columns are filled with default values (1, 2, 3, … for Entry 1, 2, 3, …).
- **ImportFromTinyDB(tinyDB,tag) (method)**: Imports data from the specified TinyDB component by taking the value identified by the specified tag value. The expected TinyDB value is a list formatted in the same way as described in [`ImportFromList`](#ChartData2D.ImportFromList). Does not overwrite any data.
- **ImportFromWeb(web,xValueColumn,yValueColumn) (method)**: Imports data from the specified Web component by taking the specified x column for the x values, and the specified y column for the y values. Prior to calling this function, the Web component’s Get method has to be called to load the data. The usage of the gotValue event in the Web component is unnecessary. The expected response of the Web component is a JSON or CSV formatted file for this function to work. Empty columns are filled with default values (1, 2, 3, … for Entry 1, 2, 3, …).
- **RemoveDataSource() (method)**: Removes the currently attached Data Source from the Chart Data component. Doing so will result in no more updates from the Data Source being sent, however, the current data will not be removed.
- **RemoveEntry(x,y) (method)**: Removes an entry with the specified x and y value, provided it exists. See [`AddEntry`](#ChartData2D.AddEntry) for an explanation of the valid entry values.

## Trendline

The Trendline component can be used to visualize the trend of a data series represented by a ChartData2D component. It must be added to a Chart component. To associate a ChartData2D instance, either set the ChartData property in the design view of the app or use the setter block. The Trendline will update automatically if its associated ChartData2D is changed.

There are four models available for the Trendline: Linear, Quadratic, Logarithmic, and Exponential. Depending on which model you use, certain properties of the Trendline component will provide relevant values.

- Linear: y = m*x + b, where m is LinearCoefficient and b is YIntercept
- Quadratic: y = a*x<sup>2</sup> + b*x + c, where a is QuadraticCoefficient, b is LinearCoefficient, and c is YIntercept
- Logarithmic: y = a + b*ln(x), where a is LogarithmConstant and b is LogarithmCoefficient
- Exponential: y = a*b<sup>x</sup>, where a is the ExponentialCoefficient and b is the ExponentialBase

For all models, the r<sup>2</sup> correlation will be reported through the RSquared property block.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Trendline(
  Name: "Trendline1",
  ChartData: "",
  Color: #00000000,
  Extend: true,
  Model: "Linear",
  StrokeStyle: 1,
  StrokeWidth: 1.0,
  Visible: true,
)
```

Property get/set in blocks (for example `Color`; block properties are validated against the descriptor):

```ai2
Trendline1.Color = 42    // setter
value = Trendline1.Color    // getter
```

Events:

```ai2
when Trendline1.Updated(results) { /* ... */ }
```

Methods:

```ai2
call Trendline1.DisconnectFromChartData()
result = call Trendline1.GetResultValue(value)
```

### Properties

- **ChartData (component wo)**: The data series for which to compute the line of best fit.
- **Color (color)**: The color of the line of best fit.
- **CorrelationCoefficient (number ro bo)**: The correlation coefficient of the trendline to the data.
- **ExponentialBase (number ro bo)**: The base of the exponential term in the equation y = a*b^x.
- **ExponentialCoefficient (number ro bo)**: The coefficient of the exponential term in the equation y = a*b^x.
- **Extend (boolean)**: Whether to extend the line of best fit beyond the data.
- **LinearCoefficient (number ro bo)**: The coefficient of the linear term in the trendline.
- **LogarithmCoefficient (number ro bo)**: The coefficient of the logarithmic term in the equation y = a + b*ln(x).
- **LogarithmConstant (number ro bo)**: The constant term in the logarithmic equation y = a + b*ln(x).
- **Model (com google appinventor components common BestFitModelEnum)**: The model to use for the line of best fit.
- **Predictions (list ro bo)**: The predictions for the trendline.
- **QuadraticCoefficient (number ro bo)**: The coefficient of the quadratic term in the trendline, if any.
- **RSquared (number ro bo)**: The r-squared coefficient of determination for the trendline.
- **Results (dictionary ro bo)**: Obtain a copy of the most recent values computed by the line of best fit.
- **StrokeStyle (com google appinventor components common StrokeStyleEnum)**: The style of the best fit line.
- **StrokeWidth (number)**: The width of the best fit line.
- **Visible (boolean)**: Whether the line of best fit is visible.
- **XIntercepts (any ro bo)**: The X-intercepts of the trendline (where the line crosses the X-axis), if any. Possible values are NaN (no intercept), a single value (one intercept), or a list of values.
- **YIntercept (number ro bo)**: The Y-intercept of the trendline (constant term).

### Events

- **Updated(results)**: Event indicating that the line of best fit has been updated.

### Methods

- **DisconnectFromChartData() (method)**: Disconnect the Trendline from a previously associated ChartData2D.
- **GetResultValue(value) (method returns any)**: Get the field of the most recent values computed by the line of best fit. The available values vary based on the model used. For example, a linear model will have slope and Yintercept fields whereas a quadratic model will have x^2, slope, and intercept fields.
