# User Interface

> Source: <https://ai2a.appinventor.mit.edu/reference/components/userinterface.html>

[« Back to index](index.md)

Table of Contents:

- [Button](#Button)
- [CheckBox](#CheckBox)
- [CircularProgress](#CircularProgress)
- [DatePicker](#DatePicker)
- [Image](#Image)
- [Label](#Label)
- [LinearProgress](#LinearProgress)
- [ListPicker](#ListPicker)
- [ListView](#ListView)
- [Notifier](#Notifier)
- [PasswordTextBox](#PasswordTextBox)
- [Screen](#Screen)
- [Slider](#Slider)
- [Spinner](#Spinner)
- [Switch](#Switch)
- [TextBox](#TextBox)
- [TimePicker](#TimePicker)
- [WebViewer](#WebViewer)

## Button

Button with the ability to detect clicks. Many aspects of its appearance can be changed, as well as whether it is clickable (`Enabled`). Its properties can be changed in the Designer or in the Blocks Editor.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Button(
  Name: "Button1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  Left: 0,
  Shape: 0,
  ShowFeedback: true,
  Text: "",
  TextAlignment: 1,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
Button1.Text = "Updated"    // setter
value = Button1.Text    // getter
```

Events:

```ai2
when Button1.Click { /* ... */ }
when Button1.GotFocus { /* ... */ }
when Button1.LongClick { /* ... */ }
when Button1.LostFocus { /* ... */ }
when Button1.TouchDown { /* ... */ }
when Button1.TouchUp { /* ... */ }
```

### Properties

- **BackgroundColor (color)**: Specifies the `Button` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#Button.Image) has been set, the color change will not be visible until the [`Image`](#Button.Image) is removed.
- **Enabled (boolean)**: Specifies whether the `Button` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `Button` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `Button` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `Button` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `Button` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `Button` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Button` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `Button` ’s image. If there is both an `Image` and a [`BackgroundColor`](#Button.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Shape (number)**: Specifies the shape of the `Button` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#Button.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `Button` with an assigned [`Image`](#Button.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `Button` .
- **TextAlignment (number)**: Specifies the alignment of the `Button` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `Button` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `Button` should be visible on the screen. Value is `true` if the `Button` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Button` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Button` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Click()**: Indicates that the user tapped and released the `Button` .
- **GotFocus()**: Indicates the cursor moved over the `Button` so it is now possible to click it.
- **LongClick()**: Indicates that the user held the `Button` down.
- **LostFocus()**: Indicates the cursor moved away from the `Button` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `Button` was pressed down.
- **TouchUp()**: Indicates that the `Button` has been released.

### Methods

None

## CheckBox

`CheckBox` components can detect user taps and can change their boolean state in response.

A `CheckBox` component raises an event when the user taps it. There are many properties affecting its appearance that can be set in the Designer or Blocks Editor.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
CheckBox(
  Name: "CheckBox1",
  BackgroundColor: #00FFFFFF,
  Checked: false,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Left: 0,
  Text: "",
  TextColor: #FF000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
CheckBox1.Text = "Updated"    // setter
value = CheckBox1.Text    // getter
```

Events:

```ai2
when CheckBox1.Changed { /* ... */ }
when CheckBox1.GotFocus { /* ... */ }
when CheckBox1.LostFocus { /* ... */ }
```

### Properties

- **BackgroundColor (color)**: Specifies the background color of the `CheckBox` as an alpha-red-green-blue integer.
- **Checked (boolean)**: Set to `true` if the box is checked, `false` otherwise.
- **Enabled (boolean)**: Specifies whether the `CheckBox` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `CheckBox` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `CheckBox` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `CheckBox` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `CheckBox` as default, serif, sans serif, or monospace.
- **Height (number bo)**: Specifies the `CheckBox` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `CheckBox` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Text (text)**: Specifies the text displayed by the `CheckBox` .
- **TextColor (color)**: Specifies the text color of the `CheckBox` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `CheckBox` should be visible on the screen. Value is `true` if the `CheckBox` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `CheckBox` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `CheckBox` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Changed()**: User tapped and released the `CheckBox` .
- **GotFocus()**: `CheckBox` became the focused component.
- **LostFocus()**: `CheckBox` stopped being the focused component.

### Methods

None

## CircularProgress

Component for CircularProgress

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
CircularProgress(
  Name: "CircularProgress1",
  Color: #FF0000FF,
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Color`; block properties are validated against the descriptor):

```ai2
CircularProgress1.Color = 42    // setter
value = CircularProgress1.Color    // getter
```

### Properties

- **Color (color)**: Change the indeterminate color of the circular progress bar.
- **Height (number bo)**: Specifies the `CircularProgress` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `CircularProgress` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `CircularProgress` should be visible on the screen. Value is `true` if the `CircularProgress` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `CircularProgress` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `CircularProgress` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## DatePicker

A button that, when clicked on, launches a popup dialog to allow the user to select a date on the Gregorian Calendar.

Note: Date and time are manipulated using methods in the [Clock](sensors.md) component.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
DatePicker(
  Name: "DatePicker1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  Left: 0,
  Shape: 0,
  ShowFeedback: true,
  Text: "",
  TextAlignment: 1,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
DatePicker1.Text = "Updated"    // setter
value = DatePicker1.Text    // getter
```

Events:

```ai2
when DatePicker1.AfterDateSet { /* ... */ }
when DatePicker1.GotFocus { /* ... */ }
when DatePicker1.LostFocus { /* ... */ }
when DatePicker1.TouchDown { /* ... */ }
when DatePicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call DatePicker1.LaunchPicker()
call DatePicker1.SetDateToDisplay(year,month,day)
call DatePicker1.SetDateToDisplayFromInstant(instant)
```

### Properties

- **BackgroundColor (color)**: Specifies the `DatePicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#DatePicker.Image) has been set, the color change will not be visible until the [`Image`](#DatePicker.Image) is removed.
- **Day (number ro bo)**: Returns the Day of the month that was last picked using the DatePicker.
- **Enabled (boolean)**: Specifies whether the `DatePicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `DatePicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `DatePicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `DatePicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `DatePicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `DatePicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `DatePicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `DatePicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#DatePicker.BackgroundColor) specified, only the `Image` will be visible.
- **Instant (InstantInTime ro bo)**: Returns instant of the date that was last picked using the DatePicker.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Month (number ro bo)**: Returns the number of the Month that was last picked using the DatePicker.
- **MonthInText (text ro bo)**: Returns the name of the Month that was last picked using the DatePicker.
- **Shape (number)**: Specifies the shape of the `DatePicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#DatePicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `DatePicker` with an assigned [`Image`](#DatePicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `DatePicker` .
- **TextAlignment (number)**: Specifies the alignment of the `DatePicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `DatePicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `DatePicker` should be visible on the screen. Value is `true` if the `DatePicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `DatePicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `DatePicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .
- **Year (number ro bo)**: Returns the Year that was last picked using the DatePicker.

### Events

- **AfterDateSet()**: Event that runs after the user chooses a Date in the dialog.
- **GotFocus()**: Indicates the cursor moved over the `DatePicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `DatePicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `DatePicker` was pressed down.
- **TouchUp()**: Indicates that the `DatePicker` has been released.

### Methods

- **LaunchPicker() (method)**: Launches the DatePicker dialog. The [`AfterDateSet`](#DatePicker.AfterDateSet) event will be run after the user confirms their selection.
- **SetDateToDisplay(year,month,day) (method)**: Allows the user to set the date to be displayed when the date picker opens. Valid values for the month field are 1-12 and 1-31 for the day field.
- **SetDateToDisplayFromInstant(instant) (method)**: Allows the user to set the date from the instant to be displayed when the date picker opens.

## Image

Component for displaying images and basic animations.

The picture to display, and other aspects of the Image’s appearance, can be specified in the Designer or in the Blocks Editor.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Image(
  Name: "Image1",
  AlternateText: "",
  Animated: true,
  Clickable: false,
  Left: 0,
  Picture: "",
  RotationAngle: 0.0,
  ScalePictureToFit: false,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Animated`; block properties are validated against the descriptor):

```ai2
Image1.Animated = true    // setter
value = Image1.Animated    // getter
```

Events:

```ai2
when Image1.Click { /* ... */ }
```

Methods:

```ai2
call Image1.ResetAnimation()
```

### Properties

- **AlternateText (text wo)**: A written description of what the image looks like.
- **Animated (boolean)**: Controls whether an animated GIF image is playing. Setting to true resumes animation; setting to false pauses at the current frame. Has no effect on non-animated images.
- **Animation (text wo bo)**: This is a limited form of animation that can attach a small number of motion types to images. The allowable motions are `ScrollRightSlow` , `ScrollRight` , `ScrollRightFast` , `ScrollLeftSlow` , `ScrollLeft` , `ScrollLeftFast` , and `Stop` .
- **Clickable (boolean)**: Specifies whether the image should be clickable or not.
- **Height (number bo)**: Specifies the `Image` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Image` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Picture (text)**: Specifies the path of the `Image` ’s `Picture` .
- **RotationAngle (number)**: The angle at which the image picture appears rotated. This rotation does not appear on the designer screen, only on the device.
- **ScalePictureToFit (boolean)**: Specifies whether the image should be resized to match the size of the ImageView.
- **Scaling (number bo)**: This property determines how the picture scales according to the Height or Width of the Image. Scale proportionally (0) preserves the picture aspect ratio. Scale to fit (1) matches the Image area, even if the aspect ratio changes.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `Image` should be visible on the screen. Value is `true` if the `Image` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Image` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Image` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Click()**: An event that occurs when an image is clicked.

### Methods

- **ResetAnimation() (method)**: Resets the animation of an animated GIF image to the first frame. If the animation is playing it continues playing from the beginning; if paused it remains paused on the first frame.

## Label

Labels are components used to show text.

_[image: Example of a label]_

A label displays text which is specified by the `Text` property. Other properties, all of which can be set in the Designer or Blocks Editor, control the appearance and placement of the text.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Label(
  Name: "Label1",
  BackgroundColor: #00FFFFFF,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  HTMLFormat: false,
  HasMargins: true,
  Left: 0,
  Text: "",
  TextAlignment: 0,
  TextColor: #FF000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
Label1.Text = "Updated"    // setter
value = Label1.Text    // getter
```

### Properties

- **BackgroundColor (color)**: Specifies the label’s background color as an alpha-red-green-blue integer.
- **FontBold (boolean)**: Specifies whether the label’s text should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the label’s text should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the label’s text’s font size, measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the label’s text’s font face as default, serif, sans serif, or monospace.
- **HTMLContent (text ro bo)**: Returns the content of the Label as HTML. This is only useful if the HTMLFormat property is true.
- **HTMLFormat (boolean)**: Specifies the label’s text’s format
- **HasMargins (boolean)**: Specifies whether the label should have margins. This margin value is not well coordinated with the designer, where the margins are defined for the arrangement, not just for individual labels.
- **Height (number bo)**: Specifies the `Label` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Label` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Text (text)**: Specifies the text displayed by the label.
- **TextAlignment (number)**: Specifies the alignment of the label’s text: center, normal (e.g., left-justified if text is written left to right), or opposite (e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the label’s text color as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `Label` should be visible on the screen. Value is `true` if the `Label` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Label` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Label` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## LinearProgress

Component for LinearProgress

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
LinearProgress(
  Name: "LinearProgress1",
  Indeterminate: true,
  IndeterminateColor: #FF0000FF,
  Left: 0,
  Maximum: 100,
  Minimum: 0,
  ProgressColor: #FF0000FF,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Indeterminate`; block properties are validated against the descriptor):

```ai2
LinearProgress1.Indeterminate = true    // setter
value = LinearProgress1.Indeterminate    // getter
```

Events:

```ai2
when LinearProgress1.ProgressChanged(progress) { /* ... */ }
```

Methods:

```ai2
call LinearProgress1.IncrementProgressBy(value)
```

### Properties

- **Indeterminate (boolean)**: Indicate whether this progress bar is in indeterminate mode.
- **IndeterminateColor (color)**: Change the indeterminate color of the progress bar.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Maximum (number)**: Set the upper range of the progress bar max.
- **Minimum (number)**: Set the lower range of the progress bar to min. This function works only for devices with API >= 26
- **Progress (number bo)**: Get the progress bar’s current level of progress.
- **ProgressColor (color)**: Change the progress color of the progress bar.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `LinearProgress` should be visible on the screen. Value is `true` if the `LinearProgress` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `LinearProgress` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `LinearProgress` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **ProgressChanged(progress)**: Event that indicates that the progress of the progress bar has been changed. Returns the current progress value. If “Indeterminate” is set to true, then it returns “0”.

### Methods

- **IncrementProgressBy(value) (method)**: Increase the progress bar’s progress by the specified amount.

## ListPicker

A button that, when clicked on, displays a list of texts for the user to choose among. The texts can be specified through the Designer or Blocks Editor by setting the [`ElementsFromString`](#ListPicker.ElementsFromString) property to their string-separated concatenation (for example, `choice 1, choice 2, choice 3`) or by setting the [`Elements`](#ListPicker.Elements) property to a List in the Blocks editor.

Setting property [`ShowFilterBar`](#ListPicker.ShowFilterBar) to `true`, will make the list searchable. Other properties affect the appearance of the button ([`TextAlignment`](#ListPicker.TextAlignment), [`BackgroundColor`](#ListPicker.BackgroundColor), etc.) and whether it can be clicked on ([`Enabled`](#ListPicker.Enabled)).

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ListPicker(
  Name: "ListPicker1",
  BackgroundColor: #00000000,
  ElementsFromString: "",
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  ItemBackgroundColor: #FF000000,
  ItemTextColor: #FFFFFFFF,
  Left: 0,
  Selection: "",
  Shape: 0,
  ShowFeedback: true,
  ShowFilterBar: false,
  Text: "",
  TextAlignment: 1,
  TextColor: #00000000,
  Title: "",
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
ListPicker1.Text = "Updated"    // setter
value = ListPicker1.Text    // getter
```

Events:

```ai2
when ListPicker1.AfterPicking { /* ... */ }
when ListPicker1.BeforePicking { /* ... */ }
when ListPicker1.GotFocus { /* ... */ }
when ListPicker1.LostFocus { /* ... */ }
when ListPicker1.TouchDown { /* ... */ }
when ListPicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call ListPicker1.Open()
```

### Properties

- **BackgroundColor (color)**: Specifies the `ListPicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#ListPicker.Image) has been set, the color change will not be visible until the [`Image`](#ListPicker.Image) is removed.
- **Elements (list bo)**: Specifies the list of choices to display.
- **ElementsFromString (text wo)**: Set the list of choices from a string of comma-separated values.
- **Enabled (boolean)**: Specifies whether the `ListPicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `ListPicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `ListPicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `ListPicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `ListPicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `ListPicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `ListPicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `ListPicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#ListPicker.BackgroundColor) specified, only the `Image` will be visible.
- **ItemBackgroundColor (color)**: The background color of the `ListPicker` items.
- **ItemTextColor (color)**: The text color of the ListPicker items.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Selection (text)**: The selected item. When directly changed by the programmer, the [`SelectionIndex`](#ListPicker.SelectionIndex) property is also changed to the first item in the [`ListPicker`](#ListPicker) with the given value. If the value is not in [`Elements`](#ListPicker.Elements) , [`SelectionIndex`](#ListPicker.SelectionIndex) will be set to 0.
- **SelectionIndex (number bo)**: Selection index property setter method.
- **Shape (number)**: Specifies the shape of the `ListPicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#ListPicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `ListPicker` with an assigned [`Image`](#ListPicker.Image) is pressed.
- **ShowFilterBar (boolean)**: If `true` , the ListPicker will show a search filter bar.
- **Text (text)**: Specifies the text displayed by the `ListPicker` .
- **TextAlignment (number)**: Specifies the alignment of the `ListPicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `ListPicker` as an alpha-red-green-blue integer.
- **Title (text)**: Optional title displayed at the top of the list of choices.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `ListPicker` should be visible on the screen. Value is `true` if the `ListPicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `ListPicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `ListPicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Event to be raised after the `ListPicker` activity returns its result and the properties have been filled in.
- **BeforePicking()**: Event to raise when the `ListPicker` is clicked or the picker is shown using the [`Open`](#ListPicker.Open) method. This event occurs before the picker is displayed, and can be used to prepare the picker before it is shown.
- **GotFocus()**: Indicates the cursor moved over the `ListPicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `ListPicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `ListPicker` was pressed down.
- **TouchUp()**: Indicates that the `ListPicker` has been released.

### Methods

- **Open() (method)**: Opens the `ListPicker` , as though the user clicked on it.

## ListView

This is a visible component that displays a list of text and image elements in your [`Screen`](#Screen) to display. Simple lists of strings may be set using the [`ElementsFromString`](#ListView.ElementsFromString) property. More complex lists of elements containing multiple strings and/or images can be created using the [`ListData`](#ListView.ListData) and [`ListViewLayout`](#ListView.ListViewLayout) properties.

[Information on Layouts](https://ai2a.appinventor.mit.edu/reference/other/advanced-listview.html)

Warning: This component will not work correctly on Screens that are scrollable if its [`Height`](#ListView.Height) is set to Fill Parent.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ListView(
  Name: "ListView1",
  BackgroundColor: #FF000000,
  BounceEdgeEffect: false,
  DividerColor: #FFFFFFFF,
  DividerThickness: 0,
  ElementColor: #00FFFFFF,
  ElementCornerRadius: 0,
  ElementMarginsWidth: 0,
  ElementsFromString: "",
  FontSize: 22.0,
  FontSizeDetail: 14.0,
  FontTypeface: 0,
  FontTypefaceDetail: 0,
  HintText: "Search list...",
  ImageHeight: 200,
  ImageWidth: 200,
  Left: 0,
  ListData: "",
  ListViewLayout: 0,
  MultiSelect: false,
  Orientation: 0,
  Selection: "",
  SelectionColor: #FFCCCCCC,
  ShowFilterBar: false,
  TextAlignmentDetail: 0,
  TextAlignmentMain: 0,
  TextColor: #FFFFFFFF,
  TextColorDetail: #FFFFFFFF,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `BackgroundColor`; block properties are validated against the descriptor):

```ai2
ListView1.BackgroundColor = 42    // setter
value = ListView1.BackgroundColor    // getter
```

Events:

```ai2
when ListView1.AfterPicking { /* ... */ }
```

Methods:

```ai2
call ListView1.AddItem(mainText,detailText,imageName)
call ListView1.AddItemAtIndex(index,mainText,detailText,imageName)
call ListView1.AddItems(itemsList)
call ListView1.AddItemsAtIndex(index,itemsList)
result = call ListView1.CreateElement(mainText,detailText,imageName)
result = call ListView1.GetDetailText(listElement)
result = call ListView1.GetImageName(listElement)
result = call ListView1.GetMainText(listElement)
call ListView1.Refresh()
call ListView1.RemoveItemAtIndex(index)
```

### Properties

- **BackgroundColor (color)**: The color of the `ListView` background.
- **BounceEdgeEffect (boolean)**: Sets the bounce effect function. `true` will enable the function, `false` will disable.
- **DividerColor (color)**: The color of the `ListView` divider.
- **DividerThickness (number)**: Specifies the divider thickness of list view. If the thickness is 0, the divider is not visible.
- **ElementColor (color)**: The color of the `ListView` element.
- **ElementCornerRadius (number)**: Specifies the corner radius of the list view element.
- **ElementMarginsWidth (number)**: Specifies the width of the margins of a list view element. If margins width > 0, then the divider is not displayed.
- **Elements (list bo)**: Specifies the list of choices to display.
- **ElementsFromString (text wo)**: Set the list of choices specified as a string with the elements separated by commas such as: Cheese,Fruit,Bacon,Radish.
- **FontSize (number)**: Specifies the font size of the element’s main text.
- **FontSizeDetail (number)**: Specifies the font size of the element’s detail text.
- **FontTypeface (text do)**: Specifies the label’s text’s font face as default, serif, sans serif, or monospace.
- **FontTypefaceDetail (text do)**: Specifies the label’s text’s font face as default, serif, sans serif, or monospace.
- **Height (number bo)**: Specifies the `ListView` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `ListView` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **HintText (text)**: Sets hint on the filter bar.
- **ImageHeight (number)**: Specifies the image height of ListView layouts containing images
- **ImageWidth (number)**: Specifies the image width of ListView layouts containing images
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **ListData (text do)**: Specifies data to be displayed in the ListView elements. This property sets the elements specified in [`ListViewLayout`](#ListView.ListViewLayout) . For example, if the chosen layout is `Image,MainText` this property will allow any number of elements to be defined, each containing a filename for Image and a string for MainText. Designer only property.
- **ListViewLayout (number)**: Specifies type of layout for ListView row.
- **MultiSelect (boolean)**: Whether the user can select more than one element at a time. `true` makes a tap add a row to, or remove it from, [`SelectedItems`](#ListView.SelectedItems) ; `false` makes each tap replace the previous selection.

Turning this on or off clears whatever is selected at the time, since a set built up in one mode has no meaning in the other.

- **Orientation (number)**: Specifies the layout’s orientation. This may be: `Vertical` , which displays elements in rows one after the other; or `Horizontal` , which displays one element at a time and allows the user to swipe left or right to brows the elements.
- **SelectedItems (list ro bo)**: Returns every element the user has selected, in the order they were picked. Unless [`MultiSelect`](#ListView.MultiSelect) is enabled this holds at most one element, since selecting a row replaces the previous selection.
- **Selection (text)**: Returns the text in the `ListView` at the position of [`SelectionIndex`](#ListView.SelectionIndex) .

While [`MultiSelect`](#ListView.MultiSelect) is enabled this is the text of the row the user touched last. Read [`SelectedItems`](#ListView.SelectedItems) for every element that is selected now.

- **SelectionColor (color)**: The color of the item when it is selected.
- **SelectionDetailText (text ro bo)**: Returns the Secondary or Detail text in the ListView at the position set by SelectionIndex
- **SelectionIndex (number bo)**: The index of the currently selected item, starting at `1` . If no item is selected, the value will be `0` . If an attempt is made to set this to a number less than `1` or greater than the number of items in the `ListView` , `SelectionIndex` will be set to `0` , and [`Selection`](#ListView.Selection) will be set to the empty text.

While [`MultiSelect`](#ListView.MultiSelect) is enabled this is the row the user touched last, which may have been touched to deselect it. Read [`SelectedItems`](#ListView.SelectedItems) for what is selected now.

- **ShowFilterBar (boolean)**: Sets visibility of the filter bar. `true` will show the bar, `false` will hide it.
- **TextAlignmentDetail (number)**: Specifies the alignment of the detail text in ListView elements: center, normal (e.g., left-justified if text is written left to right), or opposite (e.g., right-justified if text is written left to right).
- **TextAlignmentMain (number)**: Specifies the alignment of the main text in ListView elements: center, normal (e.g., left-justified if text is written left to right), or opposite (e.g., right-justified if text is written left to right).
- **TextColor (color)**: The text color of the `ListView` items.
- **TextColorDetail (color)**: Specifies the color of the secondary text in a ListView layout
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `ListView` should be visible on the screen. Value is `true` if the `ListView` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `ListView` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `ListView` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Simple event to be raised after the an element has been chosen in the list. The selected element is available in the [`Selection`](#ListView.Selection) property.

While [`MultiSelect`](#ListView.MultiSelect) is enabled this is raised for every tap, including a tap that takes a row back out of [`SelectedItems`](#ListView.SelectedItems).

### Methods

- **AddItem(mainText,detailText,imageName) (method)**: Add new Item to list
- **AddItemAtIndex(index,mainText,detailText,imageName) (method)**: Add new Item to list at a given index
- **AddItems(itemsList) (method)**: Add new Items to list
- **AddItemsAtIndex(index,itemsList) (method)**: Add new Items to list at specific index
- **CreateElement(mainText,detailText,imageName) (method returns dictionary)**: Creates a
- **GetDetailText(listElement) (method returns text)**: Get the Detail Text of a ListView element.
- **GetImageName(listElement) (method returns text)**: Get the filename of the image of a ListView element that has been uploaded to Media.
- **GetMainText(listElement) (method returns text)**: Get the Main Text of a ListView element.
- **RemoveItemAtIndex(index) (method)**: Removes Item from list at a given index

## Notifier

The Notifier component displays alert messages and creates Android log entries through an assortment of methods.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Notifier(
  Name: "Notifier1",
  BackgroundColor: #FF444444,
  NotifierLength: 1,
  TextColor: #FFFFFFFF,
)
```

Property get/set in blocks (for example `BackgroundColor`; block properties are validated against the descriptor):

```ai2
Notifier1.BackgroundColor = 42    // setter
value = Notifier1.BackgroundColor    // getter
```

Events:

```ai2
when Notifier1.AfterChoosing(choice) { /* ... */ }
when Notifier1.AfterTextInput(response) { /* ... */ }
when Notifier1.ChoosingCanceled { /* ... */ }
when Notifier1.TextInputCanceled { /* ... */ }
```

Methods:

```ai2
call Notifier1.DismissProgressDialog()
call Notifier1.LogError(message)
call Notifier1.LogInfo(message)
call Notifier1.LogWarning(message)
call Notifier1.ShowAlert(notice)
call Notifier1.ShowChooseDialog(message,title,button1Text,button2Text,cancelable)
call Notifier1.ShowMessageDialog(message,title,buttonText)
call Notifier1.ShowPasswordDialog(message,title,cancelable)
call Notifier1.ShowProgressDialog(message,title)
call Notifier1.ShowTextDialog(message,title,cancelable)
```

### Properties

- **BackgroundColor (color)**: Specifies the background color for alerts (not dialogs).
- **NotifierLength (number)**: Specifies the length of time that the alert is shown – either “short” or “long”.
- **TextColor (color)**: Specifies the text color for alerts (not dialogs).

### Events

- **AfterChoosing(choice)**: Event after the user has made a selection for [`ShowChooseDialog`](#Notifier.ShowChooseDialog) .
- **AfterTextInput(response)**: Event raised after the user has responded to [`ShowTextDialog`](#Notifier.ShowTextDialog) .
- **ChoosingCanceled()**: Event raised when the user cancels choosing an option. [`ShowChooseDialog`](#Notifier.ShowChooseDialog) .
- **TextInputCanceled()**: Event raised when the user cancels [`ShowPasswordDialog`](#Notifier.ShowPasswordDialog) , or [`ShowTextDialog`](#Notifier.ShowTextDialog) .

### Methods

- **DismissProgressDialog() (method)**: Dismisses the alert created by the ShowProgressDialog block
- **LogError(message) (method)**: Writes an error message to the Android system log. See the Google Android documentation for how to access the log.
- **LogInfo(message) (method)**: Writes an information message to the Android log.
- **LogWarning(message) (method)**: Writes a warning message to the Android log. See the Google Android documentation for how to access the log.
- **ShowAlert(notice) (method)**: Display a temporary notification.
- **ShowChooseDialog(message,title,button1Text,button2Text,cancelable) (method)**: Shows a dialog box with two buttons, from which the user can choose. If `cancelable` is `true` there will be an additional CANCEL button. Pressing a button will raise the [`AfterChoosing`](#Notifier.AfterChoosing) event. The “choice” parameter to [`AfterChoosing`](#Notifier.AfterChoosing) will be the text on the button that was pressed, or “Cancel” if the CANCEL button was pressed. If canceled, the [`TextInputCanceled`](#Notifier.TextInputCanceled) event will also run.
- **ShowMessageDialog(message,title,buttonText) (method)**: Display an alert dialog with a single button that dismisses the alert.
- **ShowPasswordDialog(message,title,cancelable) (method)**: Shows a dialog box where the user can enter password (input is masked), after which the [`AfterTextInput`](#Notifier.AfterTextInput) event will be raised. If `cancelable` is `true` there will be an additional CANCEL button. The [`AfterTextInput`](#Notifier.AfterTextInput) and [`TextInputCanceled`](#Notifier.TextInputCanceled) events behave the same way as described in [`ShowTextDialog`](#Notifier.ShowTextDialog) .
- **ShowProgressDialog(message,title) (method)**: Shows a dialog box with an optional title and message (use empty strings if they are not wanted). This dialog box contains a spinning artifact to indicate that the program is working. It cannot be canceled by the user but must be dismissed by the App Inventor Program by using the [`DismissProgressDialog`](#Notifier.DismissProgressDialog) method.
- **ShowTextDialog(message,title,cancelable) (method)**: Shows a dialog box where the user can enter text, after which the [`AfterTextInput`](#Notifier.AfterTextInput) event will be raised. If `cancelable` is `true` there will be an additional CANCEL button. Entering text will raise the [`AfterTextInput`](#Notifier.AfterTextInput) event. The “response” parameter to [`AfterTextInput`](#Notifier.AfterTextInput) will be the text that was entered, or “Cancel” if the CANCEL button was pressed. If canceled, the [`TextInputCanceled`](#Notifier.TextInputCanceled) event will also run.

## PasswordTextBox

Users enter passwords in a password text box component, which hides the text that has been typed in it.

_[image: Example of a PasswordTextBox]_

A password text box is the same as the ordinary [`TextBox`](#TextBox) component, except that it does not display the characters typed by the user.

You can get or set the value of the text in the box with the [`Text`](#PasswordTextBox.Text) property. If [`Text`](#PasswordTextBox.Text) is blank, you can use the [`Hint`](#PasswordTextBox.Hint) property to provide the user with a suggestion of what to type. The [`Hint`](#PasswordTextBox.Hint) appears as faint text in the box.

Password text box components are usually used with a [`Button`](#Button) component. The user taps the `Button` after entering text.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
PasswordTextBox(
  Name: "PasswordTextBox1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Hint: "",
  HintColor: #FF888888,
  Left: 0,
  NumbersOnly: false,
  Text: "",
  TextAlignment: 0,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
PasswordTextBox1.Text = "Updated"    // setter
value = PasswordTextBox1.Text    // getter
```

Events:

```ai2
when PasswordTextBox1.GotFocus { /* ... */ }
when PasswordTextBox1.LostFocus { /* ... */ }
when PasswordTextBox1.TextChanged { /* ... */ }
```

Methods:

```ai2
call PasswordTextBox1.MoveCursorTo(position)
call PasswordTextBox1.MoveCursorToEnd()
call PasswordTextBox1.MoveCursorToStart()
call PasswordTextBox1.RequestFocus()
```

### Properties

- **BackgroundColor (color)**: The background color of the `PasswordTextBox` `. You can choose a color by name in the Designer or in the Blocks Editor. The default background color is ‘default’ (shaded 3-D look).
- **Enabled (boolean)**: If set, user can enter text into the `PasswordTextBox` .
- **FontBold (boolean)**: Specifies whether the text of the `PasswordTextBox` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `PasswordTextBox` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `PasswordTextBox` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: The text font face of the `PasswordTextBox` . Valid values are `0` (default), `1` (serif), `2` (sans serif), or `3` (monospace).
- **Height (number bo)**: Specifies the `PasswordTextBox` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `PasswordTextBox` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Hint (text)**: `PasswordTextBox` hint for the user.
- **HintColor (color)**: Specifies the color of the hint of the PasswordTextBox.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **NumbersOnly (boolean)**: If true, then this `PasswordTextBox` `accepts only numbers as keyboard input. Numbers can include a decimal point and an optional leading minus sign. This applies to keyboard input only. Even if` NumbersOnly `is true, you can set the text to anything at all using the [` Text`](#PasswordTextBox.Text) property.
- **PasswordVisible (boolean bo)**: Specifies whether the password is hidden (default) or shown.
- **Text (text)**: The text in the `PasswordTextBox` , which can be set by the programmer in the Designer or Blocks Editor, or it can be entered by the user (unless the [`Enabled`](#PasswordTextBox.Enabled) property is false).
- **TextAlignment (number)**: Specifies the alignment of the `PasswordTextBox` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `PasswordTextBox` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `PasswordTextBox` should be visible on the screen. Value is `true` if the `PasswordTextBox` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `PasswordTextBox` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `PasswordTextBox` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **GotFocus()**: Event raised when the `PasswordTextBox` is selected for input, such as by the user touching it.
- **LostFocus()**: Event raised when the `PasswordTextBox` is no longer selected for input, such as if the user touches a different text box.
- **TextChanged()**: Event raised when the text of the PasswordTextBox is changed, either by the user or the program.

### Methods

- **MoveCursorTo(position) (method)**: Repositions the cursor of the PasswordTextBox before the character at the given 1-indexed position. If the given position is larger than the length of the PasswordTextBox, the cursor will be moved to the end of the text; and if the given position is smaller or equal to 1, the cursor will be moved to the start.
- **MoveCursorToEnd() (method)**: Repositions the cursor to the end of the PasswordTextBox’s text.
- **MoveCursorToStart() (method)**: Repositions the cursor to the start of the PasswordTextBox’s text.
- **RequestFocus() (method)**: Request focus to current `PasswordTextBox` .

## Screen

Top-level component containing all other components in the program.

### DSL syntax

Screen/Form declaration (all Form properties from **Properties** below are valid as `Property: value`; child components go inside the braces):

```ai2
screen Screen1(
  AboutScreen: "",
  AccentColor: #FFFF4081,
  ActionBar: false,
  AlignHorizontal: 1,
  AlignVertical: 1,
  AndroidMinSdk: 14,
  AppName: "",
  BackgroundColor: #FFFFFFFF,
  BackgroundImage: "",
  BigDefaultText: false,
  BlocksToolkit: "",
  CloseScreenAnimation: "default",
  DefaultFileScope: "App",
  HighContrast: false,
  Icon: "",
  IosMinSdk: 12.0,
  NSBluetoothAlwaysUsageDescription: "",
  NSBluetoothPeripheralUsageDescription: "",
  NSCameraUsageDescription: "",
  NSContactsUsageDescription: "",
  NSLocationWhenInUseUsageDescription: "",
  NSMicrophoneUsageDescription: "",
  NSSpeechRecognitionUsageDescription: "",
  OpenScreenAnimation: "default",
  PrimaryColor: #FF3F51B5,
  PrimaryColorDark: #FF303F9F,
  ScreenOrientation: "unspecified",
  Scrollable: false,
  ShowListsAsJson: true,
  ShowStatusBar: true,
  Sizing: "Responsive",
  Theme: "AppTheme.Light.DarkActionBar",
  Title: "Screen1",
  TitleVisible: true,
  TutorialURL: "",
  VersionCode: 1,
  VersionName: 1.0,
) {
  // screen components here
}
```

Property get/set in blocks (for example `AboutScreen`; block properties are validated against the descriptor):

```ai2
Screen1.AboutScreen = "Updated"    // setter
value = Screen1.AboutScreen    // getter
```

Events:

```ai2
when Screen1.BackPressed { /* ... */ }
when Screen1.ErrorOccurred(component, functionName, errorNumber, message) { /* ... */ }
when Screen1.Initialize { /* ... */ }
when Screen1.OtherScreenClosed(otherScreenName, result) { /* ... */ }
when Screen1.PermissionDenied(component, functionName, permissionName) { /* ... */ }
when Screen1.PermissionGranted(permissionName) { /* ... */ }
when Screen1.ScreenOrientationChanged { /* ... */ }
```

Methods:

```ai2
call Screen1.AskForPermission(permissionName)
call Screen1.HideKeyboard()
```

### Properties

- **AboutScreen (text)**: Information about the screen. It appears when “About this Application” is selected from the system menu. Use it to tell users about your app. In multiple screen apps, each screen has its own `AboutScreen` info.
- **AccentColor (color do)**: This is the accent color used for highlights and other user interface accents in newer versions of Android. Components affected by this property include dialogs created by the [`Notifier`](#Notifier) , the [`DatePicker`](#DatePicker) , and others.
- **AlignHorizontal (number)**: A number that encodes how contents of the screen are aligned horizontally. The choices are: `1` (left aligned), `3` (horizontally centered), `2` (right aligned).
- **AlignVertical (number)**: A number that encodes how the contents of the arrangement are aligned vertically. The choices are: `1` (aligned at the top), `2` (vertically centered), `3` (aligned at the bottom). Vertical alignment has no effect if the screen is scrollable.
- **AndroidMinSdk (text wo do)**: The minimum Android API level required to install this app. The build system may automatically raise this value if selected components require a higher APIlevel.
- **AppName (text wo do)**: This is the display name of the installed application in the phone. If the `AppName` is blank, it will be set to the name of the project when the project is built.
- **BackgroundColor (color)**: Specifies the `Screen` ’s background color as an alpha-red-green-blue integer. If an [`BackgroundImage`](#Screen.BackgroundImage) has been set, the color change will not be visible until the [`BackgroundImage`](#Screen.BackgroundImage) is removed.
- **BackgroundImage (text)**: Specifies the path of the `Screen` ’s background image. If there is both an `BackgroundImage` and a [`BackgroundColor`](#Screen.BackgroundColor) specified, only the `BackgroundImage` will be visible.
- **BigDefaultText (boolean)**: When checked, all default size text will be increased in size.
- **BlocksToolkit (text wo do)**: Choose the set of components you’ll need for your project. A smaller set is good for beginner projects, while experts can use all options to build complex apps. For example, the Beginner Toolkit gives you access to all the features you need for our novice tutorials and curriculum.</p><p>You can always change your toolkit in Project Properties, so your choice now won’t limit the future possibilities for your app.</p>
- **CloseScreenAnimation (text)**: Sets the animation type for the transition of this form closing and returning to a form behind it in the activity stack.
- **DefaultFileScope (com google appinventor components common FileScopeEnum wo do)**: Specifies the default scope used when components access files. Note that the [File](storage.md) component has its own property for controlling file scopes.
- **Height (number ro bo)**: Returns the Screen height in pixels (y-size).
- **HighContrast (boolean)**: When checked, there will be high contrast mode turned on.
- **Icon (text wo do)**: The image used for your App’s display icon should be a square png or jpeg image with dimensions up to 1024x1024 pixels. Larger images may cause compiling or installing the app to fail. The build server will generate images of standard dimensions for Android devices.
- **IosMinSdk (text wo do)**: Specifies the minimum iOS SDK version required to run the app.
- **NSBluetoothAlwaysUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to Bluetooth on iOS 13 and later.
- **NSBluetoothPeripheralUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to Bluetooth peripherals prior to iOS 13.
- **NSCameraUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to the camera.
- **NSContactsUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to Contacts.
- **NSLocationWhenInUseUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to user location.
- **NSMicrophoneUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to the microphone.
- **NSSpeechRecognitionUsageDescription (text wo do)**: Specifies the iOS privacy explanation of why the app needs access to speech recognition.
- **OpenScreenAnimation (text)**: Sets the animation type for the transition of this form opening.
- **Platform (text ro bo)**: Gets the name of the underlying platform running the app. Currently, this is the text “Android”. Other platforms may be supported in the future.
- **PlatformVersion (text ro bo)**: Gets the version number of the platform running the app. This is typically a dotted version number, such as 10.0. Any value can be returned, however, so you should take care to handle unexpected data. If the platform version is unavailable, the empty text will be returned.
- **PrimaryColor (color do)**: This is the primary color used as part of the Android theme, including coloring the `Screen` ’s title bar.
- **PrimaryColorDark (color do)**: This is the primary color used when the Theme property is specified to be Dark. It applies to a number of elements, including the `Screen` ’s title bar.
- **ScreenOrientation (text)**: Declares the requested screen orientation, specified as a text value. Commonly used values are `landscape` , `portrait` , `sensor` , `user` and `unspecified` . See the Android developer documentation for the complete list of possible [options](https://developer.android.com/reference/android/R.attr.html#screenOrientation) .
- **Scrollable (boolean)**: When checked, there will be a vertical scrollbar on the screen, and the height of the application can exceed the physical height of the device. When unchecked, the application height is constrained to the height of the device.
- **ShowListsAsJson (boolean do)**: If `true` (the default), lists will be shown as strings in JSON/Python notation for example [1, “a”, true]. If `false` , lists will be shown in the LISP notation, for example (1 a true). **Note:** This property appears only in Screen1 and the value for Screen1 determines the behavior for all screens in the app.
- **ShowStatusBar (boolean)**: The status bar is the topmost bar on the screen. This property reports whether the status bar is visible.
- **Sizing (text wo do)**: If set to responsive (the default), screen layouts will use the actual resolution of the device. See the [documentation on responsive design](https://ai2a.appinventor.mit.edu/reference/other/responsiveDesign.html) in App Inventor for more information. If set to fixed, screen layouts will be created for a single fixed-size screen and autoscaled. **Note:** This property appears on Screen1 only and controls the sizing for all screens in the app.
- **Theme (text wo do)**: Selects the theme for the application. Theme can only be set at compile time and the Companion will approximate changes during live development. Possible options are: - `Classic`, which is the same as older versions of App Inventor; - `Device Default`, which gives the same theme as the version of Android running on the device and uses PrimaryColor for the Action Bar and has light buttons; - `Black Title Text`, which is the `Device Default` theme but with black title text; and - `Dark`, which is a dark version of the `Device Default` theme using `PrimaryColorDark` and having dark grey components.
- **Title (text)**: Title property setter method: sets a new caption for the form in the form’s title bar.
- **TitleVisible (boolean)**: The title bar is the top gray bar on the screen. This property reports whether the title bar is visible.
- **TutorialURL (text wo do)**: A URL which will be opened on the left side panel (which can be toggled once it is open). This is intended for projects that have an in-line tutorial as part of the project. For security reasons, only tutorials hosted on http://appinventor.mit.edu or linked to from our URL shortener (http://appinv.us) may be used here. Other URLs will be silently ignored.
- **VersionCode (number wo do)**: An integer value which must be incremented each time a new Android Application Package File (APK) is created for the Google Play Store.
- **VersionName (text wo do)**: A string which can be changed to allow Google Play Store users to distinguish between different versions of the App.
- **Width (number ro bo)**: Returns the Screen width in pixels (x-size).

### Events

- **BackPressed()**: Device back button pressed.
- **ErrorOccurred(component,functionName,errorNumber,message)**: Event raised when an error occurs. Only some errors will raise this condition. For those errors, the system will show a notification by default. You can use this event handler to prescribe an error behavior different than the default.
- **Initialize()**: The Initialize event is run when the Screen starts and is only run once per screen.
- **OtherScreenClosed(otherScreenName,result)**: Event raised when another screen has closed and control has returned to this screen.
- **PermissionDenied(component,functionName,permissionName)**: Event to handle when the app user has denied a needed permission.
- **PermissionGranted(permissionName)**: Event to handle when the app user has granted a needed permission. This event is only run when permission is granted in response to the [`AskForPermission`](#Screen.AskForPermission) method.
- **ScreenOrientationChanged()**: Screen orientation changed

### Methods

- **AskForPermission(permissionName) (method)**: Ask the user to grant access to a sensitive permission, such as `ACCESS_FINE_LOCATION` . This block is typically used as part of a [`PermissionDenied`](#Screen.PermissionDenied) event to ask for permission. If the user grants permission, the [`PermissionGranted`](#Screen.PermissionGranted) event will be run. If the user denies permission, the [`PermissionDenied`](#Screen.PermissionDenied) event will be run. **Note:** It is a best practice to only ask for permissions at the time they are needed, which App Inventor components will do when necessary. You should not use `AskForPermission` in your [`Initialize`](#Screen.Initialize) event unless access to that permission is critical to the behavior of your app and is needed up front, such as location services for a navigation app.
- **HideKeyboard() (method)**: Hide the soft keyboard

## Slider

This class is used to display a `Slider`.

_[image: Example Slider icon]_

A `Slider` is a progress bar that adds a draggable thumb. You can touch the thumb and drag left or right to set the slider thumb position. As the Slider thumb is dragged, it will trigger the [`PositionChanged`](#Slider.PositionChanged) event, reporting the position of the `Slider` thumb. The reported position of the thumb can be used to dynamically update another component attribute, such as the [`TextBox`’s `FontSize`](#TextBox.FontSize) of a `TextBox` or the [Radius](animation.md) of a `Ball`.

The `Slider` uses the following default values. However these values can be changed through the Designer or Blocks editor:

- [`MinValue`](#Slider.MinValue) = 10
- [`MaxValue`](#Slider.MaxValue) = 50
- [`ThumbPosition`](#Slider.ThumbPosition) = 30

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Slider(
  Name: "Slider1",
  ColorLeft: #FFFFC800,
  ColorRight: #FF888888,
  Left: 0,
  MaxValue: 50.0,
  MinValue: 10.0,
  NumberOfSteps: 100,
  ThumbColor: #FF444444,
  ThumbEnabled: true,
  ThumbPosition: 30.0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `ColorLeft`; block properties are validated against the descriptor):

```ai2
Slider1.ColorLeft = 42    // setter
value = Slider1.ColorLeft    // getter
```

Events:

```ai2
when Slider1.PositionChanged(thumbPosition) { /* ... */ }
when Slider1.TouchDown { /* ... */ }
when Slider1.TouchUp { /* ... */ }
```

### Properties

- **ColorLeft (color)**: Specifies the color of the slider bar to the left of the thumb as an alpha-red-green-blue integer, i.e., `0xAARRGGBB` . An alpha of `00` indicates fully transparent and `FF` means opaque.
- **ColorRight (color)**: Specifies the color of the slider bar to the right of the thumb as an alpha-red-green-blue integer, i.e., `0xAARRGGBB` . An alpha of `00` indicates fully transparent and `FF` means opaque.
- **HeightPercent (number wo bo)**: Specifies the `Slider` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **MaxValue (number)**: Sets the maximum value of slider. If the new maximum is less than the current minimum, then minimum and maximum will both be set to this value.
- **MinValue (number)**: Sets the minimum value of slider. If the new minimum is greater than the current maximum, then minimum and maximum will both be set to this value.
- **NumberOfSteps (number)**: Set the number of points on the slider scale. Combined with MinValue and MaxValue, it allows you to get the slider precision that you want, e.g. MinValue = 0, MaxValue = 150, NumberOfSteps = 1000. The slider will change position every 0.15.
- **ThumbColor (color)**: Specifies the color of the thumb slider as an alpha-red-green-blue integer, i.e., `0xAARRGGBB` . An alpha of `00` indicates fully transparent and `FF` means opaque.
- **ThumbEnabled (boolean)**: Whether or not the slider thumb is being be shown.
- **ThumbPosition (number)**: Sets the position of the slider thumb. If this value is greater than [`MaxValue`](#Slider.MaxValue) , then it will be set to same value as [`MaxValue`](#Slider.MaxValue) . If this value is less than [`MinValue`](#Slider.MinValue) , then it will be set to same value as [`MinValue`](#Slider.MinValue) .
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `Slider` should be visible on the screen. Value is `true` if the `Slider` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Slider` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Slider` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **PositionChanged(thumbPosition)**: Indicates that position of the slider thumb has changed.
- **TouchDown()**: Indicates that the user has started a touch gesture.
- **TouchUp()**: Indicates that the user has finished a touch gesture.

### Methods

None

## Spinner

A `Spinner` component that displays a dialog with a list of elements. These elements can be set in the Designer or Blocks Editor by setting the [`ElementsFromString`](#Spinner.ElementsFromString) property to a comma-separated list of values (for example, `choice 1, choice 2, choice 3`) or by setting the [`Elements`](#Spinner.Elements) property to a List in the Blocks editor. Spinners are created with the first item already selected, so selecting it does not generate an [`AfterSelecting`](#Spinner.AfterSelecting) event. Consequently it’s useful to make the first `Spinner` item be a non-choice like “Select from below…”.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Spinner(
  Name: "Spinner1",
  BackgroundColor: #00000000,
  ElementsFromString: "",
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  Left: 0,
  Prompt: "",
  Selection: "",
  ShowFeedback: true,
  TextAlignment: 1,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `BackgroundColor`; block properties are validated against the descriptor):

```ai2
Spinner1.BackgroundColor = 42    // setter
value = Spinner1.BackgroundColor    // getter
```

Events:

```ai2
when Spinner1.AfterSelecting(selection) { /* ... */ }
when Spinner1.TouchDown { /* ... */ }
when Spinner1.TouchUp { /* ... */ }
```

Methods:

```ai2
call Spinner1.DisplayDropdown()
```

### Properties

- **BackgroundColor (color)**: Specifies the `Spinner` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#Spinner.Image) has been set, the color change will not be visible until the [`Image`](#Spinner.Image) is removed.
- **Elements (list bo)**: Specifies the list of choices to display.
- **ElementsFromString (text wo)**: Set the list of choices from a string of comma-separated values.
- **Enabled (boolean)**: Specifies whether the `Spinner` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the spinner’s text should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the spinner’s text should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the spinner’s text’s font size, measured in sp(scale-independent pixels).
- **FontTypeface (text do)**: Specifies the spinner’s text’s font face as default, serif, sans serif, or monospace.
- **Height (number bo)**: Specifies the `Spinner` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Spinner` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `Spinner` ’s image. If there is both an `Image` and a [`BackgroundColor`](#Spinner.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Prompt (text)**: Specifies the text used for the title of the Spinner window.
- **Selection (text)**: Specifies the current selected item in the `Spinner` .
- **SelectionIndex (number bo)**: Set the `Spinner` selection to the element at the given index. If an attempt is made to set this to a number less than `1` or greater than the number of items in the `Spinner` , `SelectionIndex` will be set to `0` , and [`Selection`](#Spinner.Selection) will be set to the empty text.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `Spinner` with an assigned [`Image`](#Spinner.Image) is pressed.
- **TextAlignment (number do)**: Specifies the alignment of the spinner’s text: center, normal (e.g., left-justified if text is written left to right), or opposite (e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the spinner’s text color as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `Spinner` should be visible on the screen. Value is `true` if the `Spinner` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Spinner` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Spinner` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterSelecting(selection)**: Event called after the user selects an item from the dropdown list.
- **TouchDown()**: Indicates that the `Spinner` was pressed down.
- **TouchUp()**: Indicates that the `Spinner` has been released.

### Methods

- **DisplayDropdown() (method)**: Displays the dropdown list for selection, same action as when the user clicks on the spinner.

## Switch

`Switch` components can detect user taps and can change their boolean state in response. They are identical to [`CheckBox`](#CheckBox)es except in appearance.

Switches have an on (true) state and an off (false) state. A `Switch` component raises an event when the user taps it to toggle between states.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Switch(
  Name: "Switch1",
  BackgroundColor: #00FFFFFF,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Left: 0,
  On: false,
  Text: "",
  TextColor: #FF000000,
  ThumbColorActive: #FFFFFFFF,
  ThumbColorInactive: #FFCCCCCC,
  Top: 0,
  TrackColorActive: #FF00FF00,
  TrackColorInactive: #FF444444,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
Switch1.Text = "Updated"    // setter
value = Switch1.Text    // getter
```

Events:

```ai2
when Switch1.Changed { /* ... */ }
when Switch1.GotFocus { /* ... */ }
when Switch1.LostFocus { /* ... */ }
```

### Properties

- **BackgroundColor (color)**: Specifies the background color of the `Switch` as an alpha-red-green-blue integer.
- **Enabled (boolean)**: Specifies whether the `Switch` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `Switch` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `Switch` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `Switch` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `Switch` as default, serif, sans serif, or monospace.
- **Height (number bo)**: Specifies the `Switch` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Switch` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **On (boolean)**: True if the switch is in the On state, false otherwise.
- **Text (text)**: Specifies the text displayed by the `Switch` .
- **TextColor (color)**: Specifies the text color of the `Switch` as an alpha-red-green-blue integer.
- **ThumbColorActive (color)**: Specifies the `Switch` ’s thumb color when switch is in the On state.
- **ThumbColorInactive (color)**: Specifies the `Switch` ’s thumb color when switch is in the Off state.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **TrackColorActive (color)**: Specifies the `Switch` ’s track color when in the On state.
- **TrackColorInactive (color)**: Specifies the `Switch` ’s track color when in the Off state.
- **Visible (boolean)**: Specifies whether the `Switch` should be visible on the screen. Value is `true` if the `Switch` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Switch` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Switch` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Changed()**: User change the state of the `Switch` from On to Off or back.
- **GotFocus()**: `Switch` became the focused component.
- **LostFocus()**: `Switch` stopped being the focused component.

### Methods

None

## TextBox

Users enter text in a text box component.

_[image: Example of a TextBox]_

The initial or user-entered text value in a text box component is in the [`Text`](#TextBox.Text) property. If [`Text`](#TextBox.Text) is blank, you can use the [`Hint`](#TextBox.Hint) property to provide the user with a suggestion of what to type. The [`Hint`](#TextBox.Hint) appears as faint text in the box.

The [`MultiLine`](#TextBox.MultiLine) property determines if the text can have more than one line. For a single line text box, the keyboard will close automatically when the user presses the Done key. To close the keyboard for multiline text boxes, the app should use the [`HideKeyboard`](#TextBox.HideKeyboard) method or rely on the user to press the Back key.

The [`NumbersOnly`](#TextBox.NumbersOnly) property restricts the keyboard to accept numeric input only.

Other properties affect the appearance of the text box ([`TextAlignment`](#TextBox.TextAlignment), [`BackgroundColor`](#TextBox.BackgroundColor), etc.) and whether it can be used ([`Enabled`](#TextBox.Enabled)).

Text boxes are usually used with the [`Button`](#Button) component, with the user clicking on the `Button` when text entry is complete.

If the text entered by the user should not be displayed, use [`PasswordTextBox`](#PasswordTextBox) instead.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TextBox(
  Name: "TextBox1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Hint: "",
  HintColor: #FF888888,
  Left: 0,
  MultiLine: false,
  NumbersOnly: false,
  ReadOnly: false,
  Text: "",
  TextAlignment: 0,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
TextBox1.Text = "Updated"    // setter
value = TextBox1.Text    // getter
```

Events:

```ai2
when TextBox1.GotFocus { /* ... */ }
when TextBox1.LostFocus { /* ... */ }
when TextBox1.TextChanged { /* ... */ }
```

Methods:

```ai2
call TextBox1.HideKeyboard()
call TextBox1.MoveCursorTo(position)
call TextBox1.MoveCursorToEnd()
call TextBox1.MoveCursorToStart()
call TextBox1.RequestFocus()
```

### Properties

- **BackgroundColor (color)**: The background color of the `TextBox` `. You can choose a color by name in the Designer or in the Blocks Editor. The default background color is ‘default’ (shaded 3-D look).
- **Enabled (boolean)**: If set, user can enter text into the `TextBox` .
- **FontBold (boolean)**: Specifies whether the text of the `TextBox` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `TextBox` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `TextBox` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: The text font face of the `TextBox` . Valid values are `0` (default), `1` (serif), `2` (sans serif), or `3` (monospace).
- **Height (number bo)**: Specifies the `TextBox` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `TextBox` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Hint (text)**: `TextBox` hint for the user.
- **HintColor (color)**: Specifies the color of the hint of the TextBox.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **MultiLine (boolean)**: If true, then this `TextBox` accepts multiple lines of input, which are entered using the return key. For single line text boxes there is a Done key instead of a return key, and pressing Done hides the keyboard. The app should call the HideKeyboard method to hide the keyboard for a mutiline text box.
- **NumbersOnly (boolean)**: If true, then this `TextBox` `accepts only numbers as keyboard input. Numbers can include a decimal point and an optional leading minus sign. This applies to keyboard input only. Even if` NumbersOnly `is true, you can set the text to anything at all using the [` Text`](#TextBox.Text) property.
- **ReadOnly (boolean)**: Whether the TextBox is read-only. By default, this is `false` .
- **Text (text)**: The text in the `TextBox` , which can be set by the programmer in the Designer or Blocks Editor, or it can be entered by the user (unless the [`Enabled`](#TextBox.Enabled) property is false).
- **TextAlignment (number)**: Specifies the alignment of the `TextBox` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `TextBox` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `TextBox` should be visible on the screen. Value is `true` if the `TextBox` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `TextBox` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `TextBox` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **GotFocus()**: Event raised when the `TextBox` is selected for input, such as by the user touching it.
- **LostFocus()**: Event raised when the `TextBox` is no longer selected for input, such as if the user touches a different text box.
- **TextChanged()**: Event raised when the text of the TextBox is changed, either by the user or the program.

### Methods

- **HideKeyboard() (method)**: Hide the keyboard. Only multiline text boxes need this. Single line text boxes close the keyboard when the users presses the Done key.
- **MoveCursorTo(position) (method)**: Repositions the cursor of the TextBox before the character at the given 1-indexed position. If the given position is larger than the length of the TextBox, the cursor will be moved to the end of the text; and if the given position is smaller or equal to 1, the cursor will be moved to the start.
- **MoveCursorToEnd() (method)**: Repositions the cursor to the end of the TextBox’s text.
- **MoveCursorToStart() (method)**: Repositions the cursor to the start of the TextBox’s text.
- **RequestFocus() (method)**: Request focus to current `TextBox` .

## TimePicker

A button that, when clicked on, opens a dialog to allow the user to select a time.

Note: Date and time are manipulated using methods in the [`Clock`](sensors.md) component.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TimePicker(
  Name: "TimePicker1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  Left: 0,
  Shape: 0,
  ShowFeedback: true,
  Text: "",
  TextAlignment: 1,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
TimePicker1.Text = "Updated"    // setter
value = TimePicker1.Text    // getter
```

Events:

```ai2
when TimePicker1.AfterTimeSet { /* ... */ }
when TimePicker1.GotFocus { /* ... */ }
when TimePicker1.LostFocus { /* ... */ }
when TimePicker1.TouchDown { /* ... */ }
when TimePicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call TimePicker1.LaunchPicker()
call TimePicker1.SetTimeToDisplay(hour,minute)
call TimePicker1.SetTimeToDisplayFromInstant(instant)
```

### Properties

- **BackgroundColor (color)**: Specifies the `TimePicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#TimePicker.Image) has been set, the color change will not be visible until the [`Image`](#TimePicker.Image) is removed.
- **Enabled (boolean)**: Specifies whether the `TimePicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `TimePicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `TimePicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `TimePicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `TimePicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `TimePicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `TimePicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Hour (number ro bo)**: Returns the hour of the time that was last picked using the `TimePicker` `. The time returned is always in the 24hour format.
- **Image (text)**: Specifies the path of the `TimePicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#TimePicker.BackgroundColor) specified, only the `Image` will be visible.
- **Instant (InstantInTime ro bo)**: Returns the instant in time that was last picked using the `TimePicker` .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Minute (number ro bo)**: Returns the hour of the time that was last picked using the `TimePicker` . The time returned is always in the 24hour format.
- **Shape (number)**: Specifies the shape of the `TimePicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#TimePicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `TimePicker` with an assigned [`Image`](#TimePicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `TimePicker` .
- **TextAlignment (number)**: Specifies the alignment of the `TimePicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `TimePicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `TimePicker` should be visible on the screen. Value is `true` if the `TimePicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `TimePicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `TimePicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterTimeSet()**: This event is run when a user has set the time in the popup dialog.
- **GotFocus()**: Indicates the cursor moved over the `TimePicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `TimePicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `TimePicker` was pressed down.
- **TouchUp()**: Indicates that the `TimePicker` has been released.

### Methods

- **LaunchPicker() (method)**: Launches the `TimePicker` dialog.
- **SetTimeToDisplay(hour,minute) (method)**: Allows the user to set the time to be displayed when the `TimePicker` opens. Valid values for the hour field are 0-23 and 0-59 for the second field.
- **SetTimeToDisplayFromInstant(instant) (method)**: Allows the instant to set the hour and minute to be displayed when the `TimePicker` opens. Instants are used in [`Clock`](sensors.md) , [`DatePicker`](#DatePicker) , and [`TimePicker`](#TimePicker) components.

## WebViewer

Component for viewing Web pages.

_[image: WebViewer icon]_

The [`HomeUrl`](#WebViewer.HomeUrl) can be specified in the Designer or in the Blocks Editor. The view can be set to follow links when they are tapped, and users can fill in Web forms.

**Warning:** This is not a full browser. For example, pressing the phone’s hardware Back key will exit the app, rather than move back in the browser history.

You can use the [`WebViewString`](#WebViewer.WebViewString) property to communicate between your app and Javascript code running in the `WebViewer` page. In the app, you get and set [`WebViewString`](#WebViewer.WebViewString). In the `WebViewer`, you include Javascript that references the `window.AppInventor` object, using the methods `getWebViewString()` and `setWebViewString(text)`.

For example, if the `WebViewer` opens to a page that contains the Javascript command

```
 document.write("The answer is" + window.AppInventor.getWebViewString());
```

and if you set [`WebViewString`](#WebViewer.WebViewString) to “hello”, then the web page will show

```
 The answer is hello.
```

And if the Web page contains Javascript that executes the command

```
 windowAppInventor.setWebViewString("hello from Javascript"),
```

then the value of the [`WebViewString`](#WebViewer.WebViewString) property will be

```
 hello from Javascript.
```

Calling `setWebViewString` from JavaScript will also run the [`WebViewStringChange`](#WebViewer.WebViewStringChange) event so that the blocks can handle when the [`WebViewString`](#WebViewer.WebViewString) property changes.

Beginning with release nb184a, you can specify a HomeUrl beginning with `http://localhost/` to reference assets both in the Companion and in compiled apps. Previously, apps needed to use `file:///android_asset/` in compiled apps and `/sdcard/AppInventor/assets/` in the Companion. Both of these options will continue to work but the `http://localhost/` approach will work in both scenarios. You may also use “file:///appinventor_asset/” which provides more security by preventing the use of asynchronous requests from JavaScript in your assets from going out to the web.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
WebViewer(
  Name: "WebViewer1",
  FollowLinks: true,
  HomeUrl: "",
  IgnoreSslErrors: false,
  Left: 0,
  PromptforPermission: true,
  Top: 0,
  UsesCamera: false,
  UsesLocation: false,
  UsesMicrophone: false,
  Visible: true,
)
```

Property get/set in blocks (for example `FollowLinks`; block properties are validated against the descriptor):

```ai2
WebViewer1.FollowLinks = true    // setter
value = WebViewer1.FollowLinks    // getter
```

Events:

```ai2
when WebViewer1.BeforePageLoad(url) { /* ... */ }
when WebViewer1.ErrorOccurred(errorCode, description, failingUrl) { /* ... */ }
when WebViewer1.PageLoaded(url) { /* ... */ }
when WebViewer1.WebViewStringChange(value) { /* ... */ }
```

Methods:

```ai2
result = call WebViewer1.CanGoBack()
result = call WebViewer1.CanGoForward()
call WebViewer1.ClearCaches()
call WebViewer1.ClearCookies()
call WebViewer1.ClearLocations()
call WebViewer1.GoBack()
call WebViewer1.GoForward()
call WebViewer1.GoHome()
call WebViewer1.GoToUrl(url)
call WebViewer1.Reload()
call WebViewer1.RunJavaScript(js)
call WebViewer1.StopLoading()
```

### Properties

- **CurrentPageTitle (text ro bo)**: Returns the title of the page currently being viewed
- **CurrentUrl (text ro bo)**: Returns the URL currently being viewed. This could be different from the [`HomeUrl`](#WebViewer.HomeUrl) if new pages were visited by following links.
- **FollowLinks (boolean)**: Determines whether to follow links when they are tapped in the `WebViewer` . If you follow links, you can use [`GoBack`](#WebViewer.GoBack) and [`GoForward`](#WebViewer.GoForward) to navigate the browser history.
- **Height (number bo)**: Specifies the `WebViewer` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `WebViewer` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **HomeUrl (text)**: Specifies the URL of the page the `WebViewer` should initially open to. Setting this will load the page.
- **IgnoreSslErrors (boolean)**: Determine whether or not to ignore SSL errors. Set to `true` to ignore errors. Use this to accept self signed certificates from websites.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **PromptforPermission (boolean)**: Determine if the user should be prompted for permission to use the geolocation API while in the `WebViewer` . If `true` , prompt the user of the `WebViewer` to give permission to access the geolocation API. If `false` , assume permission is granted.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **UsesCamera (boolean wo do)**: Specifies whether this `WebViewer` can access the camera.
- **UsesLocation (boolean wo do)**: Specifies whether or not this `WebViewer` can access the JavaScript geolocation API.
- **UsesMicrophone (boolean wo do)**: Specifies whether this `WebViewer` can access the microphone.
- **Visible (boolean)**: Specifies whether the `WebViewer` should be visible on the screen. Value is `true` if the `WebViewer` is showing and `false` if hidden.
- **WebViewString (text bo)**: Gets the `WebView` ’s String, which is viewable through Javascript in the `WebView` as the `window.AppInventor` object.
- **Width (number bo)**: Specifies the horizontal width of the `WebViewer` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `WebViewer` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **BeforePageLoad(url)**: When a page is about to load this event is run.
- **ErrorOccurred(errorCode,description,failingUrl)**: When an error occurs this event is run.
- **PageLoaded(url)**: When a page is finished loading this event is run.
- **WebViewStringChange(value)**: Event that runs when the `AppInventor.setWebViewString` method is called from JavaScript. The new [`WebViewString`](#WebViewer.WebViewString) is given by the `value` parameter.

### Methods

- **CanGoBack() (method returns boolean)**: Returns true if the WebViewer can go back in the history list.
- **CanGoForward() (method returns boolean)**: Returns true if the WebViewer can go forward in the history list.
- **ClearCaches() (method)**: Clear the internal webview cache, both ram and disk. This is useful when using the `WebViewer` to poll a page that may not be sending appropriate cache control headers.
- **ClearCookies() (method)**: Clear the webview’s cookies. This is useful if you want to sign the user out of a website that uses them to store logins.
- **ClearLocations() (method)**: Clear Stored Location permissions. When the geolocation API is used in the `WebViewer` , the end user is prompted on a per URL basis for whether or not permission should be granted to access their location. This function clears this information for all locations. As the permissions interface is not available on phones older then Eclair, this function is a no-op on older phones.
- **GoBack() (method)**: Go back to the previous page in the history list. Does nothing if there is no previous page.
- **GoForward() (method)**: Go forward to the next page in the history list. Does nothing if there is no next page.
- **GoHome() (method)**: Loads the page from the home URL. This happens automatically when home URL is changed.
- **GoToUrl(url) (method)**: Load the page at the given URL.
- **Reload() (method)**: Reload the current page.
- **RunJavaScript(js) (method)**: Run JavaScript in the current page.
- **StopLoading() (method)**: Stop loading a page.
