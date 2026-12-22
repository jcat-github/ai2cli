# Media

> Source: <https://ai2a.appinventor.mit.edu/reference/components/media.html>

[« Back to index](index.md)

Table of Contents:

- [Camcorder](#Camcorder)
- [Camera](#Camera)
- [FilePicker](#FilePicker)
- [ImagePicker](#ImagePicker)
- [Player](#Player)
- [Sound](#Sound)
- [SoundRecorder](#SoundRecorder)
- [SpeechRecognizer](#SpeechRecognizer)
- [TextToSpeech](#TextToSpeech)
- [Translator](#Translator)
- [VideoPlayer](#VideoPlayer)

## Camcorder

A component to record a video using the device’s camcorder. After the video is recorded, the name of the file on the phone containing the clip is available as an argument to the [`AfterRecording`](#Camcorder.AfterRecording) event. The file name can be used, for example, to set the source property of a [`VideoPlayer`](#VideoPlayer) component.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Camcorder(
  Name: "Camcorder1",
)
```

Events:

```ai2
when Camcorder1.AfterRecording(clip) { /* ... */ }
```

Methods:

```ai2
call Camcorder1.RecordVideo()
```

### Properties

None

### Events

- **AfterRecording(clip)**: Indicates that a video was recorded with the camera and provides the path to the stored video.

### Methods

- **RecordVideo() (method)**: Records a video, then raises the [`AfterRecording`](#Camcorder.AfterRecording) event.

## Camera

Use a camera component to take a picture on the phone.

`Camera` is a non-visible component that takes a picture using the device’s camera. After the picture is taken, the path to the file on the phone containing the picture is available as an argument to the [`AfterPicture`](#Camera.AfterPicture) event. The path can be used, for example, as the [`Picture`](userinterface.md) property of an [`Image`](https://ai2a.appinventor.mit.edu/reference/components/userinterface.html3Image) component.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Camera(
  Name: "Camera1",
)
```

Property get/set in blocks (for example `UseFront`; block properties are validated against the descriptor):

```ai2
Camera1.UseFront = true    // setter
value = Camera1.UseFront    // getter
```

Events:

```ai2
when Camera1.AfterPicture(image) { /* ... */ }
```

Methods:

```ai2
call Camera1.TakePicture()
```

### Properties

None

### Events

- **AfterPicture(image)**: Called after the picture is taken. The text argument `image` is the path that can be used to locate the image on the phone.

### Methods

- **TakePicture() (method)**: Takes a picture, then raises the [`AfterPicture`](#Camera.AfterPicture) event.

## FilePicker

The `FilePicker` component is a button-like component that when clicked by the user will prompt them to select a file from the system. The picker can also be programmatically opened by calling its [Open](media.md) method. Using the FilePicker requires Android 4.4 or higher or iOS 11 or higher.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
FilePicker(
  Name: "FilePicker1",
  Action: "Pick Existing File",
  BackgroundColor: #00000000,
  Enabled: true,
  FontBold: false,
  FontItalic: false,
  FontSize: 14.0,
  FontTypeface: 0,
  Image: "",
  Left: 0,
  MimeType: "*/*",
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
FilePicker1.Text = "Updated"    // setter
value = FilePicker1.Text    // getter
```

Events:

```ai2
when FilePicker1.AfterPicking { /* ... */ }
when FilePicker1.BeforePicking { /* ... */ }
when FilePicker1.GotFocus { /* ... */ }
when FilePicker1.LostFocus { /* ... */ }
when FilePicker1.TouchDown { /* ... */ }
when FilePicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call FilePicker1.Open()
```

### Properties

- **Action (com google appinventor components common FileActionEnum)**: Sets the desired action for the FilePicker. One of: - Pick Existing File: Open an existing file - Pick Directory: Open an existing directory - Pick New File: Create a new file for saving
- **BackgroundColor (color)**: Specifies the `FilePicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#FilePicker.Image) has been set, the color change will not be visible until the [`Image`](#FilePicker.Image) is removed.
- **Enabled (boolean)**: Specifies whether the `FilePicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `FilePicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `FilePicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `FilePicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `FilePicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `FilePicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `FilePicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `FilePicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#FilePicker.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **MimeType (text)**: Sets the desired MIME type for picking a file.
- **Selection (text ro bo)**: Returns the selected file, possibly as a content URI.
- **Shape (number)**: Specifies the shape of the `FilePicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#FilePicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `FilePicker` with an assigned [`Image`](#FilePicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `FilePicker` .
- **TextAlignment (number)**: Specifies the alignment of the `FilePicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `FilePicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `FilePicker` should be visible on the screen. Value is `true` if the `FilePicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `FilePicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `FilePicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Event to be raised after the `FilePicker` activity returns its result and the properties have been filled in.
- **BeforePicking()**: Event to raise when the `FilePicker` is clicked or the picker is shown using the [`Open`](#FilePicker.Open) method. This event occurs before the picker is displayed, and can be used to prepare the picker before it is shown.
- **GotFocus()**: Indicates the cursor moved over the `FilePicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `FilePicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `FilePicker` was pressed down.
- **TouchUp()**: Indicates that the `FilePicker` has been released.

### Methods

- **Open() (method)**: Opens the `FilePicker` , as though the user clicked on it.

## ImagePicker

A special-purpose button. When the user taps an `ImagePicker`, the device’s image gallery appears, and the user can choose an image. After an image is picked, it is saved, and the [`Selection`](#ImagePicker.Selection) property will be the name of the file where the image is stored. In order to not fill up storage, a maximum of 10 images will be stored. Picking more images will delete previous images, in order from oldest to newest.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ImagePicker(
  Name: "ImagePicker1",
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
ImagePicker1.Text = "Updated"    // setter
value = ImagePicker1.Text    // getter
```

Events:

```ai2
when ImagePicker1.AfterPicking { /* ... */ }
when ImagePicker1.BeforePicking { /* ... */ }
when ImagePicker1.GotFocus { /* ... */ }
when ImagePicker1.LostFocus { /* ... */ }
when ImagePicker1.TouchDown { /* ... */ }
when ImagePicker1.TouchUp { /* ... */ }
```

Methods:

```ai2
call ImagePicker1.Open()
```

### Properties

- **BackgroundColor (color)**: Specifies the `ImagePicker` ’s background color as an alpha-red-green-blue integer. If an [`Image`](#ImagePicker.Image) has been set, the color change will not be visible until the [`Image`](#ImagePicker.Image) is removed.
- **Enabled (boolean)**: Specifies whether the `ImagePicker` should be active and clickable.
- **FontBold (boolean)**: Specifies whether the text of the `ImagePicker` should be bold. Some fonts do not support bold.
- **FontItalic (boolean)**: Specifies whether the text of the `ImagePicker` should be italic. Some fonts do not support italic.
- **FontSize (number)**: Specifies the text font size of the `ImagePicker` , measured in sp(scale-independent pixels).
- **FontTypeface (text)**: Specifies the text font face of the `ImagePicker` as default, serif, sans serif, monospace, or custom font typeface. To add a custom typeface, upload a .ttf file to the project’s media.
- **Height (number bo)**: Specifies the `ImagePicker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `ImagePicker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Image (text)**: Specifies the path of the `ImagePicker` ’s image. If there is both an `Image` and a [`BackgroundColor`](#ImagePicker.BackgroundColor) specified, only the `Image` will be visible.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Selection (text ro bo)**: Path to the file containing the image that was selected.
- **Shape (number)**: Specifies the shape of the `ImagePicker` . The valid values for this property are `0` (default), `1` (rounded), `2` (rectangle), and `3` (oval). The `Shape` will not be visible if an [`Image`](#ImagePicker.Image) is used.
- **ShowFeedback (boolean)**: Specifies if a visual feedback should be shown when a `ImagePicker` with an assigned [`Image`](#ImagePicker.Image) is pressed.
- **Text (text)**: Specifies the text displayed by the `ImagePicker` .
- **TextAlignment (number)**: Specifies the alignment of the `ImagePicker` ’s text. Valid values are: `0` (normal; e.g., left-justified if text is written left to right), `1` (center), or `2` (opposite; e.g., right-justified if text is written left to right).
- **TextColor (color)**: Specifies the text color of the `ImagePicker` as an alpha-red-green-blue integer.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `ImagePicker` should be visible on the screen. Value is `true` if the `ImagePicker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `ImagePicker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `ImagePicker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **AfterPicking()**: Event to be raised after the `ImagePicker` activity returns its result and the properties have been filled in.
- **BeforePicking()**: Event to raise when the `ImagePicker` is clicked or the picker is shown using the [`Open`](#ImagePicker.Open) method. This event occurs before the picker is displayed, and can be used to prepare the picker before it is shown.
- **GotFocus()**: Indicates the cursor moved over the `ImagePicker` so it is now possible to click it.
- **LostFocus()**: Indicates the cursor moved away from the `ImagePicker` so it is now no longer possible to click it.
- **TouchDown()**: Indicates that the `ImagePicker` was pressed down.
- **TouchUp()**: Indicates that the `ImagePicker` has been released.

### Methods

- **Open() (method)**: Opens the `ImagePicker` , as though the user clicked on it.

## Player

Multimedia component that plays audio and controls phone vibration. The name of a multimedia file is specified in the [`Source`](#Player.Source) property, which can be set in the Designer or in the Blocks Editor. The length of time for a vibration is specified in the Blocks Editor in milliseconds (thousandths of a second).

For supported audio formats, see [Android Supported Media Formats](https://developer.android.com/guide/appendix/media-formats.html).

This component is best for long sound files, such as songs, while the [`Sound`](#Sound) component is more efficient for short files, such as sound effects.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Player(
  Name: "Player1",
  Loop: false,
  PlayOnlyInForeground: true,
  Source: "",
  Volume: 50,
)
```

Property get/set in blocks (for example `Loop`; block properties are validated against the descriptor):

```ai2
Player1.Loop = true    // setter
value = Player1.Loop    // getter
```

Events:

```ai2
when Player1.Completed { /* ... */ }
when Player1.OtherPlayerStarted { /* ... */ }
when Player1.PlayerError(message) { /* ... */ }
```

Methods:

```ai2
call Player1.Pause()
call Player1.Start()
call Player1.Stop()
call Player1.Vibrate(milliseconds)
```

### Properties

- **IsPlaying (boolean ro bo)**: Reports whether the media is playing.
- **Loop (boolean)**: If true, the `Player` will loop when it plays. Setting `Loop` while the player is playing will affect the current playing.
- **PlayOnlyInForeground (boolean)**: If true (the default option), the `Player` will pause playing when leaving the current screen; if false, the `Player` continues playing whenever the current screen is displaying or not.
- **Source (text)**: Sets the audio source.
- **Volume (number)**: Sets the volume property to a number between 0 and 100.

### Events

- **Completed()**: Indicates that the media has reached the end
- **OtherPlayerStarted()**: This event is signaled when another player has started (and the current player is playing or paused, but not stopped).

### Methods

- **Pause() (method)**: Suspends playing the media if it is playing.
- **Start() (method)**: Plays the media. If it was previously paused, the playing is resumed. If it was previously stopped, it starts from the beginning.
- **Stop() (method)**: Stops playing the media and seeks to the beginning of the song.
- **Vibrate(milliseconds) (method)**: Vibrates for specified number of milliseconds.

## Sound

A multimedia component that plays sound files and optionally vibrates for the number of milliseconds (thousandths of a second) specified in the Blocks Editor. The name of the sound file to play can be specified either in the Designer or in the Blocks Editor.

For supported sound file formats, see [Android Supported Media Formats](https://developer.android.com/guide/appendix/media-formats.html).

This `Sound` component is best for short sound files, such as sound effects, while the [`Player`](#Player) component is more efficient for longer sounds, such as songs.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Sound(
  Name: "Sound1",
  MinimumInterval: 500,
  Source: "",
)
```

Property get/set in blocks (for example `MinimumInterval`; block properties are validated against the descriptor):

```ai2
Sound1.MinimumInterval = 42    // setter
value = Sound1.MinimumInterval    // getter
```

Events:

```ai2
when Sound1.SoundError(message) { /* ... */ }
```

Methods:

```ai2
call Sound1.Pause()
call Sound1.Play()
call Sound1.Resume()
call Sound1.Stop()
call Sound1.Vibrate(millisecs)
```

### Properties

- **MinimumInterval (number)**: Specifies the minimum interval required between calls to [`Play`](#Sound.Play) , in milliseconds. Once the sound starts playing, all further [`Play`](#Sound.Play) calls will be ignored until the interval has elapsed.
- **Source (text)**: The name of the sound file. Only certain formats are supported. See http://developer.android.com/guide/appendix/media-formats.html.

### Events

None

### Methods

- **Pause() (method)**: Pauses playing the sound if it is being played.
- **Play() (method)**: Plays the sound.
- **Resume() (method)**: Resumes playing the sound after a pause.
- **Stop() (method)**: Stops playing the sound if it is being played.
- **Vibrate(millisecs) (method)**: Vibrates for the specified number of milliseconds.

## SoundRecorder

Multimedia component that records audio.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
SoundRecorder(
  Name: "SoundRecorder1",
  SavedRecording: "",
)
```

Property get/set in blocks (for example `SavedRecording`; block properties are validated against the descriptor):

```ai2
SoundRecorder1.SavedRecording = "Updated"    // setter
value = SoundRecorder1.SavedRecording    // getter
```

Events:

```ai2
when SoundRecorder1.AfterSoundRecorded(sound) { /* ... */ }
when SoundRecorder1.StartedRecording { /* ... */ }
when SoundRecorder1.StoppedRecording { /* ... */ }
```

Methods:

```ai2
call SoundRecorder1.Start()
call SoundRecorder1.Stop()
```

### Properties

- **SavedRecording (text)**: Specifies the path to the file where the recording should be stored. If this property is the empty string, then starting a recording will create a file in an appropriate location. If the property is not the empty string, it should specify a complete path to a file in an existing directory, including a file name with the extension .3gp.

### Events

- **AfterSoundRecorded(sound)**: Provides the location of the newly created sound.
- **StartedRecording()**: Indicates that the recorder has started, and can be stopped.
- **StoppedRecording()**: Indicates that the recorder has stopped, and can be started again.

### Methods

- **Start() (method)**: Starts recording.
- **Stop() (method)**: Stops recording.

## SpeechRecognizer

Use a `SpeechRecognizer` component to listen to the user speaking and convert the spoken sound into text using the device’s speech recognition feature.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
SpeechRecognizer(
  Name: "SpeechRecognizer1",
  UseLegacy: true,
)
```

Property get/set in blocks (for example `Language`; block properties are validated against the descriptor):

```ai2
SpeechRecognizer1.Language = "Updated"    // setter
value = SpeechRecognizer1.Language    // getter
```

Events:

```ai2
when SpeechRecognizer1.AfterGettingText(result, partial) { /* ... */ }
when SpeechRecognizer1.BeforeGettingText { /* ... */ }
```

Methods:

```ai2
call SpeechRecognizer1.GetText()
call SpeechRecognizer1.Stop()
```

### Properties

- **AvailableCountries (list ro bo)**: List of the country codes available on this device for use with SpeechRecognizer. The country codes are derived from the region subtags of the supported BCP-47 language tags (for example, US from en-US). An empty list is returned if the device does not support speech recognition or if the list has not yet been populated.
- **AvailableLanguages (list ro bo)**: List of the languages available on this device for use with SpeechRecognizer. The languages are provided as [BCP-47](https://en.wikipedia.org/wiki/IETF_language_tag) language tags such as en-US and es-MX. An empty list is returned if the device does not support speech recognition or if the list has not yet been populated.
- **Language (text bo)**: Suggests the language to use for recognizing speech. An empty string (the default) will use the system’s default language. Language is specified using a [language tag](https://en.wikipedia.org/wiki/List_of_ISO_639-1_codes) with an optional region suffix, such as en or es-MX. The set of supported languages will vary by device.
- **Result (text ro bo)**: Returns the last text produced by the recognizer.
- **UseLegacy (boolean)**: If true, a separate dialog is used to recognize speech (the default). If false, speech is recognized in the background and updates are received as it recognizes words. [`AfterGettingText`](#SpeechRecognizer.AfterGettingText) may get several calls with `partial` set to `true` . Once sufficient time has elapsed since the last utterance, or `StopListening` is called, the last string will be returned with `partial` set to `false` to indicate that it is the final recognized string and no more data will be provided until recognition is again started. See [`AfterGettingText`](#SpeechRecognizer.AfterGettingText) for more details on partial speech recognition.

### Events

- **AfterGettingText(result,partial)**: Simple event to raise after the SpeechRecognizer has recognized speech. If [`UseLegacy`](#SpeechRecognizer.UseLegacy) is `true` , then this event will only happen once at the very end of the recognition. If [`UseLegacy`](#SpeechRecognizer.UseLegacy) is `false` , then this event will run multiple times as the `SpeechRecognizer` incrementally recognizes speech. In this case, `partial` will be `true` until the recognized speech has been finalized (e.g., the user has stopped speaking), in which case `partial` will be `false` .
- **BeforeGettingText()**: Simple event to raise when the `SpeechRecognizer` is invoked but before its activity is started.

### Methods

- **GetText() (method)**: Asks the user to speak, and converts the speech to text. Signals the [`AfterGettingText`](#SpeechRecognizer.AfterGettingText) event when the result is available.
- **Stop() (method)**: Function used to forcefully stop listening speech in cases where SpeechRecognizer cannot stop automatically. This function works only when the [`UseLegacy`](#SpeechRecognizer.UseLegacy) property is set to `false` .

## TextToSpeech

The `TextToSpeech` component speaks a given text aloud. You can set the pitch and the rate of speech.

You can also set a language by supplying a language code. This changes the pronunciation of words, not the actual language spoken. For example, setting the [`Language`](#TextToSpeech.Language) to French and speaking English text will sound like someone speaking English (en) with a French accent.

You can also specify a country by supplying a [`Country`](#TextToSpeech.Country) code. This can affect the pronunciation. For example, British English (GBR) will sound different from US English (USA). Not every country code will affect every language.

The languages and countries available depend on the particular device, and can be listed with the [`AvailableLanguages`](#TextToSpeech.AvailableLanguages) and [`AvailableCountries`](#TextToSpeech.AvailableCountries) properties.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
TextToSpeech(
  Name: "TextToSpeech1",
  Country: "",
  Language: "",
  Pitch: 1.0,
  SpeechRate: 1.0,
)
```

Property get/set in blocks (for example `Country`; block properties are validated against the descriptor):

```ai2
TextToSpeech1.Country = "Updated"    // setter
value = TextToSpeech1.Country    // getter
```

Events:

```ai2
when TextToSpeech1.AfterSpeaking(result) { /* ... */ }
when TextToSpeech1.BeforeSpeaking { /* ... */ }
```

Methods:

```ai2
call TextToSpeech1.Speak(message)
call TextToSpeech1.Stop()
```

### Properties

- **AvailableCountries (list ro bo)**: List of the country codes available on this device for use with TextToSpeech. Check the Android developer documentation under supported languages to find the meanings of these abbreviations.
- **AvailableLanguages (list ro bo)**: List of the languages available on this device for use with TextToSpeech. Check the Android developer documentation under supported languages to find the meanings of these abbreviations.
- **Country (text)**: Country code to use for speech generation. This can affect the pronunciation. For example, British English (GBR) will sound different from US English (USA). Not every country code will affect every language.
- **Language (text)**: Sets the language for TextToSpeech. This changes the way that words are pronounced, not the actual language that is spoken. For example, setting the language to French and speaking English text will sound like someone speaking English with a French accent.
- **Pitch (number)**: Sets the speech pitch for the TextToSpeech. The values should be between 0 and 2 where lower values lower the tone of synthesized voice and greater values raise it. The default value is 1.0 for normal pitch.
- **Result (boolean ro bo)**: Returns `true` if the text was successfully converted to speech, otherwise `false` .
- **SpeechRate (number)**: Sets the SpeechRate for TextToSpeech. The values should be between 0 and 2 where lower values slow down the pitch and greater values accelerate it. The default value is 1.0 for normal speech rate.

### Events

- **AfterSpeaking(result)**: Event to raise after the message is spoken. The `result` will be `true` if the message is spoken successfully, otherwise it will be `false` .
- **BeforeSpeaking()**: Event to raise when Speak is invoked, before the message is spoken.

### Methods

- **Speak(message) (method)**: Speaks the given message.
- **Stop() (method)**: Stops any current speech.

## Translator

Use this component to translate words and sentences between different languages. This component needs Internet access, as it will request translations from a server at MIT (which in turn will request translations from a commercial translation service). Specify the source and target language in the form source-target using two letter language codes. So “en-es” will translate from English to Spanish while “es-ru” will translate from Spanish to Russian. If you leave out the source language, the service will attempt to detect the source language. So providing just “es” will attempt to detect the source language and translate it to Spanish.

**Note:** Translation happens asynchronously in the background. When the translation is complete, the [`GotTranslation`](#Translator.GotTranslation) event is triggered.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Translator(
  Name: "Translator1",
  ApiKey: "",
)
```

Property get/set in blocks (for example `ApiKey`; block properties are validated against the descriptor):

```ai2
Translator1.ApiKey = "Updated"    // setter
```

Events:

```ai2
when Translator1.GotTranslation(responseCode, translation) { /* ... */ }
```

Methods:

```ai2
call Translator1.RequestTranslation(languageToTranslateTo,textToTranslate)
```

### Properties

- **ApiKey (text wo)**: The API Key to use. MIT App Inventor will automatically fill this value in. You should not need to change it.

### Events

- **GotTranslation(responseCode,translation)**: Event indicating that a request has finished and has returned data (translation).

### Methods

- **RequestTranslation(languageToTranslateTo,textToTranslate) (method)**: By providing a target language to translate to (for instance, ‘es’ for Spanish, ‘en’ for English, or ‘ru’ for Russian), and a word or sentence to translate, this method will request a translation. Once the text is translated by the external service, the event [`GotTranslation`](#Translator.GotTranslation) will be executed. **Note:** Translator will attempt to detect the source language. You can also specify prepending it to the language translation, e.g., es-ru will specify Spanish to Russian translation.

## VideoPlayer

A multimedia component capable of playing videos. When the application is run, the `VideoPlayer` will be displayed as a rectangle on-screen. If the user touches the rectangle, controls will appear to play/pause, skip ahead, and skip backward within the video. The application can also control behavior by calling the [`Start`](#VideoPlayer.Start), [`Pause`](#VideoPlayer.Pause), and [`SeekTo`](#VideoPlayer.SeekTo) methods.

Video files should be in 3GPP (.3gp) or MPEG-4 (.mp4) formats. For more details about legal formats, see [Android Supported Media Formats](https://developer.android.com/guide/appendix/media-formats.html).

App Inventor only permits video files under 1 MB and limits the total size of an application to 5 MB, not all of which is available for media (video, audio, and sound) files. If your media files are too large, you may get errors when packaging or installing your application, in which case you should reduce the number of media files or their sizes. Most video editing software, such as Windows Movie Maker and Apple iMovie, can help you decrease the size of videos by shortening them or re-encoding the video into a more compact format.

You can also set the media source to a URL that points to a streaming video, but the URL must point to the video file itself, not to a program that plays the video.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
VideoPlayer(
  Name: "VideoPlayer1",
  Left: 0,
  Source: "",
  Top: 0,
  Visible: true,
  Volume: 50,
)
```

Property get/set in blocks (for example `FullScreen`; block properties are validated against the descriptor):

```ai2
VideoPlayer1.FullScreen = true    // setter
value = VideoPlayer1.FullScreen    // getter
```

Events:

```ai2
when VideoPlayer1.Completed { /* ... */ }
when VideoPlayer1.VideoPlayerError(message) { /* ... */ }
```

Methods:

```ai2
result = call VideoPlayer1.GetDuration()
call VideoPlayer1.Pause()
call VideoPlayer1.SeekTo(ms)
call VideoPlayer1.Start()
call VideoPlayer1.Stop()
```

### Properties

- **FullScreen (boolean bo)**: Sets whether the video should be shown in fullscreen or not.
- **Height (number bo)**: Specifies the component’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `VideoPlayer` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Source (text)**: Returns the “path” to the video.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `VideoPlayer` should be visible on the screen. Value is `true` if the `VideoPlayer` is showing and `false` if hidden.
- **Volume (number)**: Sets the volume property to a number between 0 and 100. Values less than 0 will be treated as 0, and values greater than 100 will be treated as 100.
- **Width (number bo)**: Specifies the component’s horizontal width, measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `VideoPlayer` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Completed()**: Indicates that the video has reached the end

### Methods

- **GetDuration() (method returns number)**: Returns duration of the video in milliseconds.
- **Pause() (method)**: Pauses playback of the video. Playback can be resumed at the same location by calling the [`Start`](#VideoPlayer.Start) method.
- **SeekTo(ms) (method)**: Seeks to the requested time (specified in milliseconds) in the video. If the video is paused, the frame shown will not be updated by the seek. The player can jump only to key frames in the video, so seeking to times that differ by short intervals may not actually move to different frames.
- **Start() (method)**: Plays the media specified by the [`Source`](#VideoPlayer.Source) .
- **Stop() (method)**: Resets to start of video and pauses it if video was playing.
