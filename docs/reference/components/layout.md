# Layout

> Source: <https://ai2a.appinventor.mit.edu/reference/components/layout.html>

[« Back to index](index.md)

Table of Contents:

- [AbsoluteArrangement](#AbsoluteArrangement)
- [HorizontalArrangement](#HorizontalArrangement)
- [HorizontalScrollArrangement](#HorizontalScrollArrangement)
- [TableArrangement](#TableArrangement)
- [VerticalArrangement](#VerticalArrangement)
- [VerticalScrollArrangement](#VerticalScrollArrangement)

## AbsoluteArrangement

Container for components that arranges them absolutely.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
AbsoluteArrangement(
  Name: "AbsoluteArrangement1",
  BackgroundColor: #00000000,
  Image: "",
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `BackgroundColor`; block properties are validated against the descriptor):

```ai2
AbsoluteArrangement1.BackgroundColor = 42    // setter
value = AbsoluteArrangement1.BackgroundColor    // getter
```

### Properties

- **BackgroundColor (color)**: Specifies the button’s background color as an alpha-red-green-blue integer. If the parameter is [`Component`’s `COLOR`](#Component.COLOR) , the original beveling is restored. If an Image has been set, the color change will not be visible until the Image is removed.
- **Height (number bo)**: Specifies the `AbsoluteArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `AbsoluteArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the button’s image.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `AbsoluteArrangement` should be visible on the screen. Value is `true` if the `AbsoluteArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `AbsoluteArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `AbsoluteArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## HorizontalArrangement

Use a horizontal arrangement component to display a group of components laid out from left to right.

This component is a formatting element in which you place components that should be displayed from left to right. If you want to have components displayed one over another, use [`VerticalArrangement`](#VerticalArrangement) instead.

In a `HorizontalArrangement`, components are arranged along the horizontal axis, vertically center-aligned.

If a `HorizontalArrangement`’s [`Height`](#HorizontalArrangement.Height) property is set to `Automatic`, the actual height of the arrangement is determined by the tallest component in the arrangement whose [`Height`](#HorizontalArrangement.Height) property is not set to `Fill Parent`. If a `HorizontalArrangment`’s [`Height`](#HorizontalArrangement.Height) property is set to `Automatic` and it contains only components whose `Height` properties are set to `Fill Parent`, the actual height of the arrangement is calculated using the automatic heights of the components. If a `HorizontalArrangement`’s [`Height`](#HorizontalArrangement.Height) property is set to `Automatic` and it is empty, the [`Height`](#HorizontalArrangement.Height) will be 100.

If a `HorizontalArrangement`’s [`Width`](#HorizontalArrangement.Width) property is set to `Automatic`, the actual width of the arrangement is determined by the sum of the widths of the components. **If a `HorizontalArrangement`’s [`Width`](#HorizontalArrangement.Width) property is set to `Automatic`, any components whose [`Width`](#HorizontalArrangement.Width) properties are set to `Fill Parent` will behave as if they were set to `Automatic`.**

If a `HorizontalArrangement`’s [`Width`](#HorizontalArrangement.Width) properties are set to `Fill Parent` will equally take up the width not occupied by other components.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
HorizontalArrangement(
  Name: "HorizontalArrangement1",
  AlignHorizontal: 1,
  AlignVertical: 1,
  BackgroundColor: #00000000,
  Image: "",
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `AlignHorizontal`; block properties are validated against the descriptor):

```ai2
HorizontalArrangement1.AlignHorizontal = 42    // setter
value = HorizontalArrangement1.AlignHorizontal    // getter
```

### Properties

- **AlignHorizontal (number)**: A number that encodes how contents of the `HorizontalArrangement` are aligned horizontally. The choices are: `1` = left aligned, `2` = right aligned, `3` = horizontally centered. Alignment has no effect if the `HorizontalArrangement` ’s [`Width`](#HorizontalArrangement.Width) is `Automatic` .
- **AlignVertical (number)**: A number that encodes how the contents of the `HorizontalArrangement` are aligned vertically. The choices are: `1` = aligned at the top, `2` = vertically centered, `3` = aligned at the bottom. Alignment has no effect if the `HorizontalArrangement` ’s [`Height`](#HorizontalArrangement.Height) is `Automatic` .
- **BackgroundColor (color)**: Specifies the background color of the HorizontalArrangement as an alpha-red-green-blue integer. If an Image has been set, the color change will not be visible until the Image is removed.
- **Height (number bo)**: Specifies the `HorizontalArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `HorizontalArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the background image of the `HorizontalArrangement` .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `HorizontalArrangement` should be visible on the screen. Value is `true` if the `HorizontalArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `HorizontalArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `HorizontalArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## HorizontalScrollArrangement

A formatting element in which to place components that should be displayed from left to right. If you wish to have components displayed one over another, use [`VerticalScrollArrangement`](#VerticalScrollArrangement) instead.

This version is scrollable.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
HorizontalScrollArrangement(
  Name: "HorizontalScrollArrangement1",
  AlignHorizontal: 1,
  AlignVertical: 1,
  BackgroundColor: #00000000,
  Image: "",
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `AlignHorizontal`; block properties are validated against the descriptor):

```ai2
HorizontalScrollArrangement1.AlignHorizontal = 42    // setter
value = HorizontalScrollArrangement1.AlignHorizontal    // getter
```

### Properties

- **AlignHorizontal (number)**: A number that encodes how contents of the `HorizontalScrollArrangement` are aligned horizontally. The choices are: `1` = left aligned, `2` = right aligned, `3` = horizontally centered. Alignment has no effect if the `HorizontalScrollArrangement` ’s [`Width`](#HorizontalScrollArrangement.Width) is `Automatic` .
- **AlignVertical (number)**: A number that encodes how the contents of the `HorizontalScrollArrangement` are aligned vertically. The choices are: `1` = aligned at the top, `2` = vertically centered, `3` = aligned at the bottom. Alignment has no effect if the `HorizontalScrollArrangement` ’s [`Height`](#HorizontalScrollArrangement.Height) is `Automatic` .
- **BackgroundColor (color)**: Specifies the background color of the HorizontalScrollArrangement as an alpha-red-green-blue integer. If an Image has been set, the color change will not be visible until the Image is removed.
- **Height (number bo)**: Specifies the `HorizontalScrollArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `HorizontalScrollArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the background image of the `HorizontalScrollArrangement` .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `HorizontalScrollArrangement` should be visible on the screen. Value is `true` if the `HorizontalScrollArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `HorizontalScrollArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `HorizontalScrollArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## TableArrangement

Use a table arrangement component to display a group of components in a tabular fashion.

This component is a formatting element in which you place components that should be displayed in tabular form.

In a `TableArrangement`, components are arranged in a grid of rows and columns, with not more than one component visible in each cell. **If multiple components occupy the same cell, only the last one will be visible.**

Within each row, components are vertically center-aligned.

The width of a column is determined by the widest component in that column. When calculating column width, the automatic width is used for components whose [`Width`](#TableArrangement.Width) property is set to `Fill Parent`. **However, each component will always fill the full width of the column that it occupies.**

The height of a row is determined by the tallest component in that row whose [`Height`](#TableArrangement.Height) property is not set to `Fill Parent`. If a row contains only components whose [`Height`](#TableArrangement.Height) properties are set to `Fill Parent`, the height of the row is calculated using the automatic heights of the components.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TableArrangement(
  Name: "TableArrangement1",
  Columns: 2,
  Left: 0,
  Rows: 2,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Height`; block properties are validated against the descriptor):

```ai2
TableArrangement1.Height = 42    // setter
value = TableArrangement1.Height    // getter
```

### Properties

- **Columns (number do)**: Determines the number of columns in the table.
- **Height (number bo)**: Specifies the `TableArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `TableArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Rows (number do)**: Determines the number of rows in the table.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `TableArrangement` should be visible on the screen. Value is `true` if the `TableArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `TableArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `TableArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## VerticalArrangement

Use a `VerticalArrangement` component to display a group of components laid out from top to bottom, left-aligned.

This component is a formatting element in which you place components that should be displayed one below another. The first child component is stored on top, the second beneath it, and so on. If you want to have components displayed next to one another, use [`HorizontalArrangement`](#HorizontalArrangement) instead.

In a `VerticalArrangement`, components are arranged along the vertical axis, left-aligned.

If a `VerticalArrangement`’s [`Width`](#VerticalArrangement.Width) property is set to `Automatic`, the actual width of the arrangement is determined by the widest component in the arrangement whose [`Width`](#VerticalArrangement.Width) property is not set to `Fill Parent`. If a `VerticalArrangement`’s [`Width`](#VerticalArrangement.Width) property is set to `Automatic` and it contains only components whose [`Width`](#VerticalArrangement.Width) properties are set to `Fill Parent`, the actual width of the arrangement is calculated using the automatic widths of the components. If a `VerticalArrangement`’s [`Width`](#VerticalArrangement.Width) property is set to `Automatic` and it is empty, the width will be 100.

If a `VerticalArrangement`’s [`Height`](#VerticalArrangement.Height) property is set to `Automatic`, the actual height of the arrangement is determined by the sum of the heights of the components. **If a `VerticalArrangement`’s [`Height`](#VerticalArrangement.Height) property is set to `Automatic`, any components whose `Height` properties are set to `Fill Parent` will behave as if they were set to `Automatic`.**

If a `VerticalArrangement`’s [`Height`](#VerticalArrangement.Height) property is set to `Fill Parent` or specified in pixels, any components whose Height properties are set to `Fill Parent` will equally take up the height not occupied by other components.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
VerticalArrangement(
  Name: "VerticalArrangement1",
  AlignHorizontal: 1,
  AlignVertical: 1,
  BackgroundColor: #00000000,
  Image: "",
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `AlignHorizontal`; block properties are validated against the descriptor):

```ai2
VerticalArrangement1.AlignHorizontal = 42    // setter
value = VerticalArrangement1.AlignHorizontal    // getter
```

### Properties

- **AlignHorizontal (number)**: A number that encodes how contents of the `VerticalArrangement` are aligned horizontally. The choices are: `1` = left aligned, `2` = right aligned, `3` = horizontally centered. Alignment has no effect if the `VerticalArrangement` ’s [`Width`](#VerticalArrangement.Width) is `Automatic` .
- **AlignVertical (number)**: A number that encodes how the contents of the `VerticalArrangement` are aligned vertically. The choices are: `1` = aligned at the top, `2` = vertically centered, `3` = aligned at the bottom. Alignment has no effect if the `VerticalArrangement` ’s [`Height`](#VerticalArrangement.Height) is `Automatic` .
- **BackgroundColor (color)**: Specifies the background color of the VerticalArrangement as an alpha-red-green-blue integer. If an Image has been set, the color change will not be visible until the Image is removed.
- **Height (number bo)**: Specifies the `VerticalArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `VerticalArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the background image of the `VerticalArrangement` .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `VerticalArrangement` should be visible on the screen. Value is `true` if the `VerticalArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `VerticalArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `VerticalArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None

## VerticalScrollArrangement

A formatting element in which to place components that should be displayed one below another. (The first child component is stored on top, the second beneath it, etc.) If you wish to have components displayed next to one another, use [`HorizontalScrollArrangement`](#HorizontalScrollArrangement) instead.

This version is scrollable.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
VerticalScrollArrangement(
  Name: "VerticalScrollArrangement1",
  AlignHorizontal: 1,
  AlignVertical: 1,
  BackgroundColor: #00000000,
  Image: "",
  Left: 0,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `AlignHorizontal`; block properties are validated against the descriptor):

```ai2
VerticalScrollArrangement1.AlignHorizontal = 42    // setter
value = VerticalScrollArrangement1.AlignHorizontal    // getter
```

### Properties

- **AlignHorizontal (number)**: A number that encodes how contents of the `VerticalScrollArrangement` are aligned horizontally. The choices are: `1` = left aligned, `2` = right aligned, `3` = horizontally centered. Alignment has no effect if the `VerticalScrollArrangement` ’s [`Width`](#VerticalScrollArrangement.Width) is `Automatic` .
- **AlignVertical (number)**: A number that encodes how the contents of the `VerticalScrollArrangement` are aligned vertically. The choices are: `1` = aligned at the top, `2` = vertically centered, `3` = aligned at the bottom. Alignment has no effect if the `VerticalScrollArrangement` ’s [`Height`](#VerticalScrollArrangement.Height) is `Automatic` .
- **BackgroundColor (color)**: Specifies the background color of the VerticalScrollArrangement as an alpha-red-green-blue integer. If an Image has been set, the color change will not be visible until the Image is removed.
- **Height (number bo)**: Specifies the `VerticalScrollArrangement` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `VerticalScrollArrangement` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the background image of the `VerticalScrollArrangement` .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `VerticalScrollArrangement` should be visible on the screen. Value is `true` if the `VerticalScrollArrangement` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `VerticalScrollArrangement` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `VerticalScrollArrangement` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

None

### Methods

None
