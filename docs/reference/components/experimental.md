# Experimental

> Source: <https://ai2a.appinventor.mit.edu/reference/components/experimental.html>

[« Back to index](index.md)

Table of Contents:

- [ChatBot](#ChatBot)
- [FirebaseDB](#FirebaseDB)
- [ImageBot](#ImageBot)

## ChatBot

The ChatBot component is a non-visible component for chatting with an AI chatbot. This version uses a proxy run by MIT that in turn uses the ChatGPT generative large language model.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ChatBot(
  Name: "ChatBot1",
  ApiKey: "",
  Model: "",
  Provider: "chatgpt",
  ServiceURL: "DEFAULT",
  System: "",
  Token: "",
)
```

Property get/set in blocks (for example `ApiKey`; block properties are validated against the descriptor):

```ai2
ChatBot1.ApiKey = "Updated"    // setter
value = ChatBot1.ApiKey    // getter
```

Events:

```ai2
when ChatBot1.ErrorOccurred(responseCode, responseText) { /* ... */ }
when ChatBot1.GotModels(models) { /* ... */ }
when ChatBot1.GotProviders(providers) { /* ... */ }
when ChatBot1.GotResponse(responseText) { /* ... */ }
when ChatBot1.GotResponseWithImage(responseText, fileName) { /* ... */ }
```

Methods:

```ai2
call ChatBot1.Converse(question)
call ChatBot1.ConverseWithImage(question,source)
call ChatBot1.CreateImage(description)
call ChatBot1.GetModels()
call ChatBot1.GetProviders()
call ChatBot1.ResetConversation()
```

### Properties

- **ApiKey (text)**: An ApiKey for ChatGPT. User supplied. If provided, we will use it instead of the API key embedded in the chat proxy service.

Note: We do not provide this as a DesignerProperty, it should be stored using the blocks, preferably using the Obfuscated Text block to provide some protection (not perfect protection) of the key embedded in a packaged app.

- **Model (text)**: Set the name of the model to use. See https://appinv.us/chatbot for the current list of supported models. Leaving this blank will result in the default model set by the provider being used
- **Provider (text)**: Set the name of the provider to use. See https://appinv.us/chatbot for the current list of supported providers.
- **ServiceURL (text)**: Set the ChatBot service URL. A setting of “DEFAULT” means that the MIT server will be used.
- **System (text)**: The “System” value given to ChatGPT. It is used to set the tone of a conversation. For example: “You are a funny person.”
- **Token (text wo)**: The MIT Access token to use. MIT App Inventor will automatically fill this value in. You should not need to change it.

### Events

- **ErrorOccurred(responseCode,responseText)**: The ErrorOccurred event will be run when an error occurs during processing, such as if your you are over usage quota, or some other error signaled by ChatGPT or PaLM. See https://appinv.us/chatbot for current information.
- **GotModels(models)**: Event fired when models list is fetched.
- **GotProviders(providers)**: Event fired when providers list is fetched.
- **GotResponse(responseText)**: Event indicating that a request has finished and has returned data (output from ChatBot).
- **GotResponseWithImage(responseText,fileName)**: Event indicating that we have received a response from the chatbot proxy which includes an Image and possibly text to go with it.

### Methods

- **Converse(question) (method)**: Ask a question of the Chat Bot. Successive calls will remember information from earlier in the conversation. Use the “ResetConversation” function to reset for a new conversation.
- **ConverseWithImage(question,source) (method)**: Ask a question of the Chat Bot using an Image. Successive calls will remember information from earlier in the conversation. Use the “ResetConversation” function to reset for a new conversation.
- **CreateImage(description) (method)**: Create an Image. Note: Only Gemini is currently supported. Do not specify a model in order to get the most up-to-date model to use.
- **GetModels() (method)**: Get the list of available models.
- **GetProviders() (method)**: Get the list of available providers.
- **ResetConversation() (method)**: Reset the current conversation, Chat bot will forget any previous conversation when responding in the future.

## FirebaseDB

The Firebase component communicates with a Web service to store and retrieve information. The component has methods to store a value under a tag and to retrieve the value associated with the tag. It also possesses a listener to fire events when stored values are changed.

[Additional Information](https://ai2a.appinventor.mit.edu/reference/other/firebaseIntro.html)

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
FirebaseDB(
  Name: "FirebaseDB1",
  DefaultURL: "",
  DeveloperBucket: "",
  FirebaseToken: "",
  FirebaseURL: "DEFAULT",
  Persist: false,
  ProjectBucket: "",
)
```

Property get/set in blocks (for example `ProjectBucket`; block properties are validated against the descriptor):

```ai2
FirebaseDB1.ProjectBucket = "Updated"    // setter
value = FirebaseDB1.ProjectBucket    // getter
```

Events:

```ai2
when FirebaseDB1.DataChanged(tag, value) { /* ... */ }
when FirebaseDB1.FirebaseError(message) { /* ... */ }
when FirebaseDB1.FirstRemoved(value) { /* ... */ }
when FirebaseDB1.GotValue(tag, value) { /* ... */ }
when FirebaseDB1.TagList(value) { /* ... */ }
```

Methods:

```ai2
call FirebaseDB1.AppendValue(tag,valueToAdd)
call FirebaseDB1.ClearTag(tag)
call FirebaseDB1.GetTagList()
call FirebaseDB1.GetValue(tag,valueIfTagNotThere)
call FirebaseDB1.RemoveFirst(tag)
call FirebaseDB1.StoreValue(tag,valueToStore)
call FirebaseDB1.Unauthenticate()
```

### Properties

- **DeveloperBucket (text do)**: Getter for the DeveloperBucket.
- **FirebaseToken (text do)**: Getter for the FirebaseToken.
- **FirebaseURL (text do)**: Specifies the URL for the Firebase.

The default value is currently my private Firebase URL, but this will eventually changed once the App Inventor Candle plan is activated.

- **Persist (boolean wo do)**: If true, variables will retain their values when off-line and the App exits. Values will be uploaded to Firebase the next time the App is run while connected to the network. This is useful for applications which will gather data while not connected to the network. Note: AppendValue and RemoveFirst will not work correctly when off-line, they require a network connection. *Note* : If you set Persist on any Firebase component, on any screen, it makes all Firebase components on all screens persistent. This is a limitation of the low level Firebase library. Also be aware that if you want to set persist to true, you should do so before connecting the Companion for incremental development.
- **ProjectBucket (text)**: Getter for the ProjectBucket.

### Events

- **DataChanged(tag,value)**: Indicates that the data in the Firebase has changed. Launches an event with the tag and value that have been updated.
- **FirebaseError(message)**: Indicates that the communication with the Firebase signaled an error.
- **FirstRemoved(value)**: Event triggered by the “RemoveFirst” function. The argument “value” is the object that was the first in the list, and which is now removed.
- **GotValue(tag,value)**: Indicates that a GetValue request has succeeded.
- **TagList(value)**: Event triggered when we have received the list of known tags. Used with the “GetTagList” Function.

### Methods

- **AppendValue(tag,valueToAdd) (method)**: Append a value to the end of a list atomically. If two devices use this function simultaneously, both will be appended and no data lost.
- **ClearTag(tag) (method)**: Asks Firebase to forget (delete or set to “null”) a given tag.
- **GetTagList() (method)**: Get the list of tags for this application. When complete a “TagList” event will be triggered with the list of known tags.
- **GetValue(tag,valueIfTagNotThere) (method)**: GetValue asks Firebase to get the value stored under the given tag. It will pass valueIfTagNotThere to GotValue if there is no value stored under the tag.
- **RemoveFirst(tag) (method)**: Return the first element of a list and atomically remove it. If two devices use this function simultaneously, one will get the first element and the the other will get the second element, or an error if there is no available element. When the element is available, the “FirstRemoved” event will be triggered.
- **StoreValue(tag,valueToStore) (method)**: Asks Firebase to store the given value under the given tag.
- **Unauthenticate() (method)**: Unauthenticate from Firebase. Firebase keeps track of credentials in a cache in shared_prefs It will re-use these credentials as long as they are valid. Given That we retrieve a FirebaseToken with a version long life, this will effectively be forever. Shared_prefs survive an application update and depending on how backup is configured on a device, it might survive an application removal and reinstallation. Normally this is not a problem, however if we change the credentials used, for example the App author is switching from one Firebase account to another, or invalided their firebase.secret, this cached credential is invalid, but will continue to be used, which results in errors. This function permits us to unauthenticate, which tosses the cached credentials. The next time authentication is needed we will use our current FirebaseToken and get fresh credentials.

## ImageBot

The ImageBot is a non-visible component that uses DALL-E 2 to create and edit images. You must supply your own OpenAI API key for this component by setting its ApiKey property in the blocks.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ImageBot(
  Name: "ImageBot1",
  ApiKey: "",
  InvertMask: true,
  Size: 256,
  Token: "",
)
```

Property get/set in blocks (for example `InvertMask`; block properties are validated against the descriptor):

```ai2
ImageBot1.InvertMask = true    // setter
value = ImageBot1.InvertMask    // getter
```

Events:

```ai2
when ImageBot1.ErrorOccurred(responseCode, responseText) { /* ... */ }
when ImageBot1.ImageCreated(fileName) { /* ... */ }
when ImageBot1.ImageEdited(fileName) { /* ... */ }
```

Methods:

```ai2
call ImageBot1.CreateImage(description)
call ImageBot1.EditImage(source,description)
call ImageBot1.EditImageWithMask(imageSource,maskSource,prompt)
```

### Properties

- **ApiKey (text wo)**: Specifies the ApiKey used to authenticate with the ImageBot.
- **InvertMask (boolean)**: Specifies whether the mask used for editing should have its alpha channel inverted.
- **Size (number)**: Specifies the size of the generated image. Can be one of 256, 512, or 1024.
- **Token (text wo)**: The MIT Access token to use. MIT App Inventor will automatically fill this value in. You should not need to change it.

### Events

- **ErrorOccurred(responseCode,responseText)**: The ErrorOccurred event will be run when an error occurs during processing, such as if you forget to provide an API key or the server is overloaded.
- **ImageCreated(fileName)**: The ImageCreated event will be run when the ImageBot successfully creates an image.
- **ImageEdited(fileName)**: The ImageCreated event will be run when the ImageBot successfully edits an image.

### Methods

- **CreateImage(description) (method)**: Create an image using the given description.
- **EditImageWithMask(imageSource,maskSource,prompt) (method)**: Edit the imageSource using the given description. The editable area of the image should be indicated by the maskSource. The sources can be a Canvas, an Image, or a string representing the path to a file.
