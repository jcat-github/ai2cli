# Social

> Source: <https://ai2a.appinventor.mit.edu/reference/components/social.html>

[« Back to index](index.md)

Table of Contents:

- [ContactPicker](#ContactPicker)
- [EmailPicker](#EmailPicker)
- [PhoneCall](#PhoneCall)
- [PhoneNumberPicker](#PhoneNumberPicker)
- [Sharing](#Sharing)
- [Texting](#Texting)

## ContactPicker

A button that, when clicked on, displays a list of the contacts to choose among. After the user has made a selection, the following properties will be set to information about the chosen contact:

- [`ContactName`](#ContactPicker.ContactName): the contact’s name
- [`EmailAddress`](#ContactPicker.EmailAddress): the contact’s primary email address
- [`EmailAddressList`](#ContactPicker.EmailAddressList): a list of the contact’s email addresses
- [`ContactUri`](#ContactPicker.ContactUri): the contact’s URI on the device
- [`PhoneNumber`](#ContactPicker.PhoneNumber): the contact’s primary phone number (on Later Android Verisons)
- [`PhoneNumberList`](#ContactPicker.PhoneNumberList): a list of the contact’s phone numbers (on Later Android Versions)
- [`Picture`](#ContactPicker.Picture): the name of the file containing the contact’s image, which can be used as a Picture property value for the Image or ImageSprite component.

Other properties affect the appearance of the button ([`TextAlignment`](#ContactPicker.TextAlignment), [`BackgroundColor`](#ContactPicker.BackgroundColor), etc.) and whether it can be clicked on ([`Enabled`](#ContactPicker.Enabled)).

The `ContactPicker` component might not work on all phones. For example, on Android systems before system 3.0, it cannot pick phone numbers, and the list of email addresses will contain only one email.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ContactPicker(
  Name: "ContactPicker1",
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
ContactPicker1.Text = "Updated"    // setter
value = ContactPicker1.Text    // getter
```

Events:

```ai2
when ContactPicker1.AfterPicking { /* ... */ }
when ContactPicker1.BeforePicking { /* ... */ }
when ContactPicker1.GotFocus { /* ... */ }
when ContactPicker1.LostFocus { /* ... */ }
when ContactPicker1.TouchDown { /* ... */ }
when ContactPicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call ContactPicker1.Open()
call ContactPicker1.ViewContact(uri)
```

### Properties

- **BackgroundColor (color)**: Specifies the `ContactPicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#ContactPicker.Image) has been set, the color change will not be visible until the [`Image`](#ContactPicker.Image) is removed.
- **ContactName (text ro bo)**: Returns the full name of the selected contact, or the empty string if a name is unavailable.
- **ContactUri (text ro bo)**: Returns a URI that specifies the location of the contact on the device.
- **EmailAddress (text ro bo)**: Returns the primary email address of the selected contact, or the empty string if an email address is unavailable.
- **EmailAddressList (list ro bo)**: Returns a list of email addresses associated with the selected contact.
- **Enabled (boolean)**: Specifies whether the `ContactPicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `ContactPicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `ContactPicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `ContactPicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `ContactPicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `ContactPicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `ContactPicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `ContactPicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#ContactPicker.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **PhoneNumber (text ro bo)**: Returns the primary phone number associated with the selected contact, or the empty string if no phone number is associated with the contact.
- **PhoneNumberList (list ro bo)**: Returns a list of phone numbers associated with the selected contact.
- **Picture (text ro bo)**: Returns a picture URI for the selected contact, which can be used to retrieve the contact’s photo and other fields.
- **Shape (number)**: Specifies the shape of the `ContactPicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#ContactPicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `ContactPicker` with an assigned [`Image`](#ContactPicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `ContactPicker` .
- **TextAlignment (number)**: Specifies the alignment of the `ContactPicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `ContactPicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `ContactPicker` should be visible on the screen. Value is `true` if the `ContactPicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `ContactPicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `ContactPicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Event to be raised after the `ContactPicker` activity returns its result and the properties have been filled in.
- **BeforePicking()**: Event to raise when the `ContactPicker` is clicked or the picker is shown using the [`Open`](#ContactPicker.Open) method. This event occurs before the picker is displayed, and can be used to prepare the picker before it is shown.
- **GotFocus()**: Indicates the cursor moved over the `ContactPicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `ContactPicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `ContactPicker` was pressed down.
- **TouchUp()**: Indicates that the `ContactPicker` has been released.

### Methods

- **Open() (method)**: Opens the `ContactPicker` , as though the user clicked on it.
- **ViewContact(uri) (method)**: Opens the selected contact’s entry in the device’s default Contacts app.

## EmailPicker

An `EmailPicker` is a kind of text box. If the user begins entering the name or email address of a contact, the phone will show a dropdown menu of choices that complete the entry. If there are many contacts, the dropdown can take several seconds to appear, and can show intermediate results while the matches are being computed.

The initial contents of the text box and the contents< after user entry is in the [`Text`](#EmailPicker.Text) property. If the [`Text`](#EmailPicker.Text) property is initially empty, the contents of the [`Hint`](#EmailPicker.Hint) property will be faintly shown in the text box as a hint to the user.

Other properties affect the appearance of the text box ([`TextAlignment`](#EmailPicker.TextAlignment), [`BackgroundColor`](#EmailPicker.BackgroundColor), etc.) and whether it can be used ([`Enabled`](#EmailPicker.Enabled)).

Text boxes like this are usually used with [`Button`](userinterface.md) components, with the user clicking on the button when text entry is complete.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
EmailPicker(
  Name: "EmailPicker1",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Hint: "",
  HintColor: #FF888888,
  Left: 0,
  Text: "",
  TextAlignment: 0,
  TextColor: #00000000,
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Text`; block properties are validated against the descriptor):

```ai2
EmailPicker1.Text = "Updated"    // setter
value = EmailPicker1.Text    // getter
```

Events:

```ai2
when EmailPicker1.GotFocus { /* ... */ }
when EmailPicker1.LostFocus { /* ... */ }
when EmailPicker1.TextChanged { /* ... */ }
```

Methods:

```ai2
call EmailPicker1.MoveCursorTo(position)
call EmailPicker1.MoveCursorToEnd()
call EmailPicker1.MoveCursorToStart()
call EmailPicker1.RequestFocus()
```

### Properties

- **BackgroundColor (color)**: The background color of the `EmailPicker` `. You can choose a color by name in the Designer or in the Blocks Editor. The default background color is ‘default’ (shaded 3-D look).
- **Enabled (boolean)**: If set, user can enter text into the `EmailPicker` .
- **FontBold (boolean)**: Specifies whether the text of the `EmailPicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `EmailPicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `EmailPicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: The text font face of the `EmailPicker` . Valid values are `0` (default), `1` (serif), `2` (sans serif), or `3` (monospace).
- **Height (number bo)**: Specifies the `EmailPicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `EmailPicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Hint (text)**: `EmailPicker` hint for the user.
- **HintColor (color)**: Specifies the color of the hint of the EmailPicker.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Text (text)**: The text in the `EmailPicker` , which can be set by the programmer in the Designer or Blocks Editor, or it can be entered by the user (unless the [`Enabled`](#EmailPicker.Enabled) property is false).
- **TextAlignment (number)**: Specifies the alignment of the `EmailPicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `EmailPicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `EmailPicker` should be visible on the screen. Value is `true` if the `EmailPicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `EmailPicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `EmailPicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **GotFocus()**: Event raised when the `EmailPicker` is selected for input, such as by the user touching it.
- **LostFocus()**: Event raised when the `EmailPicker` is no longer selected for input, such as if the user touches a different text box.
- **TextChanged()**: Event raised when the text of the EmailPicker is changed, either by the user or the program.

### Methods

- **MoveCursorTo(position) (method)**: Repositions the cursor of the EmailPicker before the character at the given 1-indexed position. If the given position is larger than the length of the EmailPicker, the cursor will be moved to the end of the text; and if the given position is smaller or equal to 1, the cursor will be moved to the start.
- **MoveCursorToEnd() (method)**: Repositions the cursor to the end of the EmailPicker’s text.
- **MoveCursorToStart() (method)**: Repositions the cursor to the start of the EmailPicker’s text.
- **RequestFocus() (method)**: Request focus to current `EmailPicker` .

## PhoneCall

A non-visible component that makes a phone call to the number specified in the [`PhoneNumber`](#PhoneCall.PhoneNumber) property, which can be set either in the Designer or Blocks Editor. The component has a [`MakePhoneCall`](#PhoneCall.MakePhoneCall) method, enabling the program to launch a phone call. You may also use [`MakePhoneCallDirect`](#PhoneCall.MakePhoneCallDirect) to directly initiate a phone call without user interaction. However, apps using this block may require further review by Google if submitted to the Play Store so it is advised to use [`MakePhoneCall`](#PhoneCall.MakePhoneCall) instead.

Often, this component is used with the [`ContactPicker`](#ContactPicker) component, which lets the user select a contact from the ones stored on the phone and sets the [`PhoneNumber`](#PhoneCall.PhoneNumber) property to [`ContactPicker`’s `PhoneNumber`](#ContactPicker.PhoneNumber) property.

To directly specify the phone number (e.g., 650-555-1212), set the [`PhoneNumber`](#PhoneCall.PhoneNumber) property to a Text with the specified digits (e.g., “6505551212”). Dashes, dots, and parentheses may be included (e.g., “(650)-555-1212”) but will be ignored; spaces may not be included.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
PhoneCall(
  Name: "PhoneCall1",
  PhoneNumber: "",
)
```

Property get/set in blocks (for example `PhoneNumber`; block properties are validated against the descriptor):

```ai2
PhoneCall1.PhoneNumber = "Updated"    // setter
value = PhoneCall1.PhoneNumber    // getter
```

Events:

```ai2
when PhoneCall1.IncomingCallAnswered(phoneNumber) { /* ... */ }
when PhoneCall1.PhoneCallEnded(status, phoneNumber) { /* ... */ }
when PhoneCall1.PhoneCallStarted(status, phoneNumber) { /* ... */ }
```

Methods:

```ai2
call PhoneCall1.MakePhoneCall()
call PhoneCall1.MakePhoneCallDirect()
```

### Properties

- **PhoneNumber (text)**: Specifies the phone number to call.

### Events

- **IncomingCallAnswered(phoneNumber)**: Event indicating that an incoming phone call is answered. `phoneNumber` is the incoming call phone number.
- **PhoneCallEnded(status,phoneNumber)**: Event indicating that a phone call has ended. The `status` can be any of: - `1`: Incoming call was missed or rejected - `2`: Incoming call was answered and hung up - `3`: Outgoing call was hung up.
- **PhoneCallStarted(status,phoneNumber)**: Event indicating that a phone call has started. The `status` can be any of: - `1`: Incoming call is ringing - `2`: Outgoing call is dialled

### Methods

- **MakePhoneCall() (method)**: Launches the default dialer app set to start a phone call using the number in the [`PhoneNumber`](#PhoneCall.PhoneNumber) property.
- **MakePhoneCallDirect() (method)**: Directly initiates a phone call using the number in the [`PhoneNumber`](#PhoneCall.PhoneNumber) property, bypassing user interaction to start the call. **Most apps should use [`MakePhoneCall`](#PhoneCall.MakePhoneCall) instead, which requires no permissions.**

## PhoneNumberPicker

A button that, when clicked on, displays a list of the contacts’ phone numbers to choose among. After the user has made a selection, the following properties will be set to information about the chosen contact:

- [`ContactName`](#PhoneNumberPicker.ContactName): the contact’s name
- [`PhoneNumber`](#PhoneNumberPicker.PhoneNumber): the contact’s phone number
- [`EmailAddress`](#PhoneNumberPicker.EmailAddress): the contact’s email address
- [`Picture`](#PhoneNumberPicker.Picture): the name of the file containing the contact’s image, which can be used as a Picture property value for the Image or ImageSprite component.

Other properties affect the appearance of the button ([`TextAlignment`](#PhoneNumberPicker.TextAlignment), [`BackgroundColor`](#PhoneNumberPicker.BackgroundColor), etc.) and whether it can be clicked on ([`Enabled`](#PhoneNumberPicker.Enabled)).

The `PhoneNumberPicker` component may not work on all Android devices. For example, on Android systems before system 3.0, the returned lists of phone numbers and email addresses will be empty.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
PhoneNumberPicker(
  Name: "PhoneNumberPicker1",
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
PhoneNumberPicker1.Text = "Updated"    // setter
value = PhoneNumberPicker1.Text    // getter
```

Events:

```ai2
when PhoneNumberPicker1.AfterPicking { /* ... */ }
when PhoneNumberPicker1.BeforePicking { /* ... */ }
when PhoneNumberPicker1.GotFocus { /* ... */ }
when PhoneNumberPicker1.LostFocus { /* ... */ }
when PhoneNumberPicker1.TouchDown { /* ... */ }
when PhoneNumberPicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call PhoneNumberPicker1.Open()
call PhoneNumberPicker1.ViewContact(uri)
```

### Properties

- **BackgroundColor (color)**: Specifies the `PhoneNumberPicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#PhoneNumberPicker.Image) has been set, the color change will not be visible until the [`Image`](#PhoneNumberPicker.Image) is removed.
- **ContactName (text ro bo)**: Returns the full name of the selected contact, or the empty string if a name is unavailable.
- **ContactUri (text ro bo)**: Returns a URI that specifies the location of the contact on the device.
- **EmailAddress (text ro bo)**: Returns the primary email address of the selected contact, or the empty string if an email address is unavailable.
- **EmailAddressList (list ro bo)**: Returns a list of email addresses associated with the selected contact.
- **Enabled (boolean)**: Specifies whether the `PhoneNumberPicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `PhoneNumberPicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `PhoneNumberPicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `PhoneNumberPicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `PhoneNumberPicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `PhoneNumberPicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `PhoneNumberPicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `PhoneNumberPicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#PhoneNumberPicker.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **PhoneNumber (text ro bo)**: Returns the primary phone number associated with the selected contact, or the empty string if no phone number is associated with the contact.
- **PhoneNumberList (list ro bo)**: Returns a list of phone numbers associated with the selected contact.
- **Picture (text ro bo)**: Returns a picture URI for the selected contact, which can be used to retrieve the contact’s photo and other fields.
- **Shape (number)**: Specifies the shape of the `PhoneNumberPicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#PhoneNumberPicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `PhoneNumberPicker` with an assigned [`Image`](#PhoneNumberPicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `PhoneNumberPicker` .
- **TextAlignment (number)**: Specifies the alignment of the `PhoneNumberPicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `PhoneNumberPicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `PhoneNumberPicker` should be visible on the screen. Value is `true` if the `PhoneNumberPicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `PhoneNumberPicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `PhoneNumberPicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Event to be raised after the `PhoneNumberPicker` activity returns its result and the properties have been filled in.
- **BeforePicking()**: Event to raise when the `PhoneNumberPicker` is clicked or the picker is shown using the [`Open`](#PhoneNumberPicker.Open) method. This event occurs before the picker is displayed, and can be used to prepare the picker before it is shown.
- **GotFocus()**: Indicates the cursor moved over the `PhoneNumberPicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `PhoneNumberPicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `PhoneNumberPicker` was pressed down.
- **TouchUp()**: Indicates that the `PhoneNumberPicker` has been released.

### Methods

- **Open() (method)**: Opens the `PhoneNumberPicker` , as though the user clicked on it.
- **ViewContact(uri) (method)**: Opens the selected contact’s entry in the device’s default Contacts app.

## Sharing

Sharing is a non-visible component that enables sharing files and/or messages between your app and other apps installed on a device. The component will display a list of the installed apps that can handle the information provided, and will allow the user to choose one to share the content with, for instance a mail app, a social network app, a texting app, and so on.

The file path can be taken directly from other components such as the [`Camera`](media.md) or the [`ImagePicker`](media.md), but can also be specified directly to read from storage. The default behaviour is to share files from the private data directory associated with your app. If the file path starts with a slash (`/`), then the file relative to `/` is shared.

Be aware that different devices treat storage differently, so a few things to try if, for instance, you have a file called `arrow.gif` in the folder `Appinventor/assets`, would be:

- `"file:///sdcard/Appinventor/assets/arrow.gif"`; or
- `"/storage/Appinventor/assets/arrow.gif"`

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Sharing(
  Name: "Sharing1",
)
```

Methods:

```ai2
call Sharing1.CopyToClipboard(text)
call Sharing1.ShareFile(file)
call Sharing1.ShareFileWithMessage(file,message)
call Sharing1.ShareMessage(message)
```

### Properties

None

### Events

None

### Methods

- **CopyToClipboard(text) (method)**: Copies the given text to the system clipboard.
- **ShareFile(file) (method)**: Shares a file through any capable application installed on the phone by displaying a list of the available apps and allowing the user to choose one from the list. The selected app will open with the file inserted on it.
- **ShareFileWithMessage(file,message) (method)**: Shares both a file and a message through any capable application installed on the phone by displaying a list of available apps and allowing the user to choose one from the list. The selected app will open with the file and message inserted on it.
- **ShareMessage(message) (method)**: Shares a message through any capable application installed on the phone by displaying a list of the available apps and allowing the user to choose one from the list. The selected app will open with the message inserted on it.

## Texting

A component that will, when the [`SendMessage`](#Texting.SendMessage) method is called, launch the device’s preferred texting app to send the text message specified in the [`SendMessage`](#Texting.SendMessage) property to the phone number specified in the [`PhoneNumber`](#Texting.PhoneNumber) property. You may also send text messages without user interaction by calling [`SendMessageDirect`](#Texting.SendMessageDirect) instead, but this adds dangerous permissions to your final app.

If the [`ReceivingEnabled`](#Texting.ReceivingEnabled) property is set to 1 messages will not be received. If [`ReceivingEnabled`](#Texting.ReceivingEnabled) is set to 2 messages will be received only when the application is running. Finally if [`ReceivingEnabled`](#Texting.ReceivingEnabled) is set to 3, messages will be received when the application is running and when the application is not running they will be queued and a notification displayed to the user.

When a message arrives, the [`MessageReceived`](#Texting.MessageReceived) event is raised and provides the sending number and message.

An app that includes this component will receive messages even when it is in the background (i.e. when it’s not visible on the screen) and, moreso, even if the app is not running, so long as it’s installed on the phone. If the phone receives a text message when the app is not in the foreground, the phone will show a notification in the notification bar. Selecting the notification will bring up the app. As an app developer, you’ll probably want to give your users the ability to control ReceivingEnabled so that they can make the phone ignore text messages.

If the [`GoogleVoiceEnabled`](#Texting.GoogleVoiceEnabled) property is true, messages can be sent over Wifi using Google Voice. This option requires that the user have a Google Voice account and that the mobile Voice app is installed on the phone. The Google Voice option works only on phones that support Android 2.0 (Eclair) or higher. **Unfortunately, receiving no longer works in Google Voice due to changes introduced in Google Voice App.**

To specify the phone number (e.g., 650-555-1212), set the PhoneNumber property to a Text string with the specified digits (e.g., 6505551212). Dashes, dots, and parentheses may be included (e.g., (650)-555-1212) but will be ignored; spaces may not be included.

Another way for an app to specify a phone number would be to include a [`PhoneNumberPicker`](#PhoneNumberPicker) component, which lets the users select a phone numbers from the ones stored in the the phone’s contacts.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Texting(
  Name: "Texting1",
  GoogleVoiceEnabled: false,
  Message: "",
  PhoneNumber: "",
  ReceivingEnabled: 1,
)
```

Property get/set in blocks (for example `GoogleVoiceEnabled`; block properties are validated against the descriptor):

```ai2
Texting1.GoogleVoiceEnabled = true    // setter
value = Texting1.GoogleVoiceEnabled    // getter
```

Events:

```ai2
when Texting1.MessageReceived(number, messageText) { /* ... */ }
```

Methods:

```ai2
call Texting1.SendMessage()
call Texting1.SendMessageDirect()
```

### Properties

- **GoogleVoiceEnabled (boolean)**: If this property is true, then SendMessage will attempt to send messages over WiFi, using Google voice.
- **Message (text)**: The message that will be sent when the [`SendMessage`](#Texting.SendMessage) method is called. The maximum length of a standard SMS message is usually 170. It may be less for languages using diacritical marks.
- **PhoneNumber (text)**: The number that the message will be sent to when the SendMessage method is called. The number is a text string with the specified digits (e.g., 6505551212). Dashes, dots, and parentheses may be included (e.g., (650)-555-1212) but will be ignored; spaces should not be included. Multiple numbers can be included if separated by commas.
- **ReceivingEnabled (number)**: If set to 1 (OFF) no messages will be received. If set to 2 (FOREGROUND) or 3 (ALWAYS) the component will respond to messages if it is running. In the case of 2 (FOREGROUND), messages received while the app is not running are discarded. In the case of 3 (ALWAYS), messages receive while the app is not running will show a notification. Selecting the notification will bring up the app and signal the [`MessageReceived`](#Texting.MessageReceived) event. Messages received when the app is dormant will be queued, and so several [`MessageReceived`](#Texting.MessageReceived) events might appear when the app awakens. As an app developer, it would be a good idea to give your users control over this property, so they can make their phones ignore text messages when your app is installed.

### Events

- **MessageReceived(number,messageText)**: Event that’s raised when a text message is received by the phone. **Using this block will add [dangerous permissions](https://developer.android.com/guide/topics/permissions/overview#dangerous_permissions) that will require additional approval if your app is submitted to the Google Play Store.**

### Methods

- **SendMessage() (method)**: Launch the phone’s default text messaging app with the message and phone number prepopulated.
- **SendMessageDirect() (method)**: Send a text message. **Using this block will add [dangerous permissions](https://developer.android.com/guide/topics/permissions/overview#dangerous_permissions) that will require additional approval if your app is submitted to the Google Play Store.**
