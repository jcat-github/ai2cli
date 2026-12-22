# LEGO® MINDSTORMS®

> Source: <https://ai2a.appinventor.mit.edu/reference/components/legomindstorms.html>

[« Back to index](index.md)

Table of Contents:

- [Ev3ColorSensor](#Ev3ColorSensor)
- [Ev3Commands](#Ev3Commands)
- [Ev3GyroSensor](#Ev3GyroSensor)
- [Ev3Motors](#Ev3Motors)
- [Ev3Sound](#Ev3Sound)
- [Ev3TouchSensor](#Ev3TouchSensor)
- [Ev3UI](#Ev3UI)
- [Ev3UltrasonicSensor](#Ev3UltrasonicSensor)
- [NxtColorSensor](#NxtColorSensor)
- [NxtDirectCommands](#NxtDirectCommands)
- [NxtDrive](#NxtDrive)
- [NxtLightSensor](#NxtLightSensor)
- [NxtSoundSensor](#NxtSoundSensor)
- [NxtTouchSensor](#NxtTouchSensor)
- [NxtUltrasonicSensor](#NxtUltrasonicSensor)

## Ev3ColorSensor

A component that provides a high-level interface to a color sensor on a LEGO MINDSTORMS EV3 robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3ColorSensor(
  Name: "Ev3ColorSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 30,
  ColorChangedEventEnabled: false,
  Mode: "reflected",
  SensorPort: 1,
  TopOfRange: 60,
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
Ev3ColorSensor1.AboveRangeEventEnabled = true    // setter
value = Ev3ColorSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when Ev3ColorSensor1.AboveRange { /* ... */ }
when Ev3ColorSensor1.BelowRange { /* ... */ }
when Ev3ColorSensor1.ColorChanged(colorCode, colorName) { /* ... */ }
when Ev3ColorSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call Ev3ColorSensor1.GetColorCode()
result = call Ev3ColorSensor1.GetColorName()
result = call Ev3ColorSensor1.GetLightLevel()
call Ev3ColorSensor1.SetAmbientMode()
call Ev3ColorSensor1.SetColorMode()
call Ev3ColorSensor1.SetReflectedMode()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the light level goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the light level goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **ColorChangedEventEnabled (boolean)**: Specifies whether the ColorChanged event should fire when the DetectColor property is set to True and the detected color changes
- **Mode (text)**: The current mode of the sensor. One of: Reflected: Senses the current light level including light reflected by the sensor. Ambient: Senses the current light level *not* including light reflected by the sensor. Color: Senses the color the sensor is pointing at.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the light level goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Light level has gone above the range.
- **BelowRange()**: Light level has gone below the range.
- **ColorChanged(colorCode,colorName)**: Called when the detected color has changed.
- **WithinRange()**: Light level has gone within the range.

### Methods

- **GetColorCode() (method returns number)**: It returns the color code for the detected color.
- **GetColorName() (method returns text)**: Returns the name of the detected color.
- **GetLightLevel() (method returns number)**: It returns the light level in percentage.

## Ev3Commands

A component that provides a low-level interface to a LEGO MINDSTORMS EV3 robot, with functions to send system or direct commands to EV3 robots.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3Commands(
  Name: "Ev3Commands1",
  BluetoothClient: "",
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3Commands1.BluetoothClient = "Updated"    // setter
value = Ev3Commands1.BluetoothClient    // getter
```

Methods:

```ai2
result = call Ev3Commands1.GetBatteryCurrent()
result = call Ev3Commands1.GetBatteryVoltage()
result = call Ev3Commands1.GetFirmwareBuild()
result = call Ev3Commands1.GetFirmwareVersion()
result = call Ev3Commands1.GetHardwareVersion()
result = call Ev3Commands1.GetOSBuild()
result = call Ev3Commands1.GetOSVersion()
call Ev3Commands1.KeepAlive(minutes)
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .

### Events

None

### Methods

- **GetBatteryCurrent() (method returns number)**: Get the battery current.
- **GetBatteryVoltage() (method returns number)**: Get the battery voltage.
- **GetFirmwareBuild() (method returns text)**: Get the firmware build on EV3.
- **GetFirmwareVersion() (method returns text)**: Get the firmware version on EV3.
- **GetHardwareVersion() (method returns text)**: Get the hardware version of EV3.
- **GetOSBuild() (method returns text)**: Get the OS build on EV3.
- **GetOSVersion() (method returns text)**: Get the OS version on EV3.
- **KeepAlive(minutes) (method)**: Keep the EV3 brick from shutdown for a period of time.

## Ev3GyroSensor

A component that provides a high-level interface to a gyro sensor on a LEGO MINDSTORMS EV3 robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3GyroSensor(
  Name: "Ev3GyroSensor1",
  BluetoothClient: "",
  Mode: "angle",
  SensorPort: 1,
  SensorValueChangedEventEnabled: false,
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3GyroSensor1.BluetoothClient = "Updated"    // setter
value = Ev3GyroSensor1.BluetoothClient    // getter
```

Events:

```ai2
when Ev3GyroSensor1.SensorValueChanged(sensorValue) { /* ... */ }
```

Methods:

```ai2
result = call Ev3GyroSensor1.GetSensorValue()
call Ev3GyroSensor1.SetAngleMode()
call Ev3GyroSensor1.SetRateMode()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .
- **Mode (text)**: Returns the mode of the sensor.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **SensorValueChangedEventEnabled (boolean)**: Returns whether the SensorValueChanged event should fire when the sensor value changed.

### Events

- **SensorValueChanged(sensorValue)**: Called then the sensor value changed.

### Methods

- **GetSensorValue() (method returns number)**: Returns the current angle or rotation speed based on current mode, or -1 if the value cannot be read from sensor.

## Ev3Motors

A component that provides both high- and low-level interfaces to control the motors on LEGO MINDSTORMS EV3.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3Motors(
  Name: "Ev3Motors1",
  BluetoothClient: "",
  EnableSpeedRegulation: true,
  MotorPorts: "ABC",
  ReverseDirection: false,
  StopBeforeDisconnect: true,
  TachoCountChangedEventEnabled: false,
  WheelDiameter: 4.32,
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3Motors1.BluetoothClient = "Updated"    // setter
value = Ev3Motors1.BluetoothClient    // getter
```

Events:

```ai2
when Ev3Motors1.TachoCountChanged(tachoCount) { /* ... */ }
```

Methods:

```ai2
result = call Ev3Motors1.GetTachoCount()
call Ev3Motors1.ResetTachoCount()
call Ev3Motors1.RotateInDistance(power,distance,useBrake)
call Ev3Motors1.RotateInDuration(power,milliseconds,useBrake)
call Ev3Motors1.RotateInTachoCounts(power,tachoCounts,useBrake)
call Ev3Motors1.RotateIndefinitely(power)
call Ev3Motors1.RotateSyncInDistance(power,distance,turnRatio,useBrake)
call Ev3Motors1.RotateSyncInDuration(power,milliseconds,turnRatio,useBrake)
call Ev3Motors1.RotateSyncInTachoCounts(power,tachoCounts,turnRatio,useBrake)
call Ev3Motors1.RotateSyncIndefinitely(power,turnRatio)
call Ev3Motors1.Stop(useBrake)
call Ev3Motors1.ToggleDirection()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .
- **EnableSpeedRegulation (boolean)**: Returns whether to keep motor rotation at constant speed.
- **MotorPorts (text)**: Specifies the motor port.
- **ReverseDirection (boolean)**: Returns if the direction of the motors is reversed.
- **StopBeforeDisconnect (boolean)**: Specifies whether to stop the drive motors before disconnecting.
- **TachoCountChangedEventEnabled (boolean)**: Returns whether the TachoCountChanged event should fire when the motor angle is increaing.
- **WheelDiameter (number)**: Returns the diameter of the wheels attached on motors.

### Events

- **TachoCountChanged(tachoCount)**: Called when the tacho count has changed.

### Methods

- **GetTachoCount() (method returns number)**: Get the current tacho count.
- **ResetTachoCount() (method)**: Set the current tacho count to zero.
- **RotateInDistance(power,distance,useBrake) (method)**: Rotate the motors in a distance.
- **RotateInDuration(power,milliseconds,useBrake) (method)**: Rotate the motors in a period of time.
- **RotateInTachoCounts(power,tachoCounts,useBrake) (method)**: Rotate the motors in a number of tacho counts.
- **RotateIndefinitely(power) (method)**: Start to rotate the motors.
- **RotateSyncInDistance(power,distance,turnRatio,useBrake) (method)**: Rotate the motors at the same speed for a distance in cm.
- **RotateSyncInDuration(power,milliseconds,turnRatio,useBrake) (method)**: Rotate the motors at the same speed in a period of time.
- **RotateSyncInTachoCounts(power,tachoCounts,turnRatio,useBrake) (method)**: Rotate the motors at the same speed in a number of tacho counts.
- **RotateSyncIndefinitely(power,turnRatio) (method)**: Start to rotate the motors at the same speed.
- **Stop(useBrake) (method)**: Stop the motors of the robot.
- **ToggleDirection() (method)**: Toggle the direction of motors.

## Ev3Sound

A component that provides a high-level interface to a LEGO MINDSTORMS EV3 robot, which provides sound functionalities.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3Sound(
  Name: "Ev3Sound1",
  BluetoothClient: "",
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3Sound1.BluetoothClient = "Updated"    // setter
value = Ev3Sound1.BluetoothClient    // getter
```

Methods:

```ai2
call Ev3Sound1.PlayTone(volume,frequency,milliseconds)
call Ev3Sound1.StopSound()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .

### Events

None

### Methods

- **PlayTone(volume,frequency,milliseconds) (method)**: Make the robot play a tone.
- **StopSound() (method)**: Stop any sound on the robot.

## Ev3TouchSensor

A component that provides a high-level interface to a touch sensor on a LEGO MINDSTORMS EV3 robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3TouchSensor(
  Name: "Ev3TouchSensor1",
  BluetoothClient: "",
  PressedEventEnabled: false,
  ReleasedEventEnabled: false,
  SensorPort: 1,
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3TouchSensor1.BluetoothClient = "Updated"    // setter
value = Ev3TouchSensor1.BluetoothClient    // getter
```

Events:

```ai2
when Ev3TouchSensor1.Pressed { /* ... */ }
when Ev3TouchSensor1.Released { /* ... */ }
```

Methods:

```ai2
result = call Ev3TouchSensor1.IsPressed()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .
- **PressedEventEnabled (boolean)**: Returns whether the Pressed event should fire when the touch sensor is pressed.
- **ReleasedEventEnabled (boolean)**: Specifies whether the Released event should fire when the touch sensor is released.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**

### Events

- **Pressed()**: Called when the touch sensor is pressed.
- **Released()**: Called when the touch sensor is pressed.

### Methods

- **IsPressed() (method returns boolean)**: Returns true if the touch sensor is pressed.

## Ev3UI

A component that provides a high-level interface to a LEGO MINDSTORMS EV3 robot, which provides graphic functionalities.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3UI(
  Name: "Ev3UI1",
  BluetoothClient: "",
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
Ev3UI1.BluetoothClient = "Updated"    // setter
value = Ev3UI1.BluetoothClient    // getter
```

Methods:

```ai2
call Ev3UI1.DrawCircle(color,x,y,radius,fill)
call Ev3UI1.DrawIcon(color,x,y,type,no)
call Ev3UI1.DrawLine(color,x1,y1,x2,y2)
call Ev3UI1.DrawPoint(color,x,y)
call Ev3UI1.DrawRect(color,x,y,width,height,fill)
call Ev3UI1.FillScreen(color)
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .

### Events

None

### Methods

- **DrawCircle(color,x,y,radius,fill) (method)**: Draw a circle on the screen.
- **DrawIcon(color,x,y,type,no) (method)**: Draw a built-in icon on screen.
- **DrawLine(color,x1,y1,x2,y2) (method)**: Draw a line on the screen.
- **DrawPoint(color,x,y) (method)**: Draw a point on the screen.
- **DrawRect(color,x,y,width,height,fill) (method)**: Draw a rectangle on the screen.
- **FillScreen(color) (method)**: Fill the screen with a color.

## Ev3UltrasonicSensor

A component that provides a high-level interface to an ultrasonic sensor on a LEGO MINDSTORMS EV3 robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Ev3UltrasonicSensor(
  Name: "Ev3UltrasonicSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 30,
  SensorPort: 1,
  TopOfRange: 90,
  Unit: "cm",
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
Ev3UltrasonicSensor1.AboveRangeEventEnabled = true    // setter
value = Ev3UltrasonicSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when Ev3UltrasonicSensor1.AboveRange { /* ... */ }
when Ev3UltrasonicSensor1.BelowRange { /* ... */ }
when Ev3UltrasonicSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call Ev3UltrasonicSensor1.GetDistance()
call Ev3UltrasonicSensor1.SetCmUnit()
call Ev3UltrasonicSensor1.SetInchUnit()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the distance goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the distance goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer** .
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **Unit (text)**: Returns the unit of distance.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the distance goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Called when the detected distance has gone above the range.
- **BelowRange()**: Called when the detected distance has gone below the range.
- **WithinRange()**: Called when the detected distance has gone within the range.

### Methods

- **GetDistance() (method returns number)**: Returns the current distance in centimeters as a value between 0 and 254, or -1 if the distance can not be read.

## NxtColorSensor

A component that provides a high-level interface to a color sensor on a LEGO MINDSTORMS NXT robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtColorSensor(
  Name: "NxtColorSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 256,
  ColorChangedEventEnabled: false,
  DetectColor: true,
  GenerateColor: "&H00FFFFFF",
  SensorPort: 3,
  TopOfRange: 767,
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
NxtColorSensor1.AboveRangeEventEnabled = true    // setter
value = NxtColorSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when NxtColorSensor1.AboveRange { /* ... */ }
when NxtColorSensor1.BelowRange { /* ... */ }
when NxtColorSensor1.ColorChanged(color) { /* ... */ }
when NxtColorSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call NxtColorSensor1.GetColor()
result = call NxtColorSensor1.GetLightLevel()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the DetectColor property is set to False and the light level goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the DetectColor property is set to False and the light level goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **ColorChangedEventEnabled (boolean)**: Specifies whether the ColorChanged event should fire when the DetectColor property is set to True and the detected color changes
- **DetectColor (boolean)**: Specifies whether the sensor should detect color light. True indicates that the sensor should detect color; False indicates that the sensor should detect light.
- **GenerateColor (number)**: Specifies the color that should generated by the sensor. Only None, Red, Green, or Blue are valid values. The sensor will not generate color when the DetectColor property is set to True.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the DetectColor property is set to False and the light level goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Light level has gone above the range. The AboveRange event will not occur if the DetectColor property is set to True or if the AboveRangeEventEnabled property is set to False.
- **BelowRange()**: Light level has gone below the range. The BelowRange event will not occur if the DetectColor property is set to True or if the BelowRangeEventEnabled property is set to False.
- **ColorChanged(color)**: Detected color has changed. The ColorChanged event will not occur if the DetectColor property is set to False or if the ColorChangedEventEnabled property is set to False.
- **WithinRange()**: Light level has gone within the range. The WithinRange event will not occur if the DetectColor property is set to True or if the WithinRangeEventEnabled property is set to False.

### Methods

- **GetColor() (method returns number)**: Returns the current detected color, or the color None if the color can not be read or if the DetectColor property is set to False.
- **GetLightLevel() (method returns number)**: Returns the current light level as a value between 0 and 1023, or -1 if the light level can not be read or if the DetectColor property is set to True.

## NxtDirectCommands

A component that provides a low-level interface to a LEGO MINDSTORMS NXT robot, with functions to send NXT Direct Commands.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtDirectCommands(
  Name: "NxtDirectCommands1",
  BluetoothClient: "",
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
NxtDirectCommands1.BluetoothClient = "Updated"    // setter
value = NxtDirectCommands1.BluetoothClient    // getter
```

Methods:

```ai2
call NxtDirectCommands1.DeleteFile(fileName)
call NxtDirectCommands1.DownloadFile(source,destination)
result = call NxtDirectCommands1.GetBatteryLevel()
result = call NxtDirectCommands1.GetBrickName()
result = call NxtDirectCommands1.GetCurrentProgramName()
result = call NxtDirectCommands1.GetFirmwareVersion()
result = call NxtDirectCommands1.GetInputValues(sensorPortLetter)
result = call NxtDirectCommands1.GetOutputState(motorPortLetter)
result = call NxtDirectCommands1.KeepAlive()
result = call NxtDirectCommands1.ListFiles(wildcard)
result = call NxtDirectCommands1.LsGetStatus(sensorPortLetter)
result = call NxtDirectCommands1.LsRead(sensorPortLetter)
call NxtDirectCommands1.LsWrite(sensorPortLetter,list,rxDataLength)
result = call NxtDirectCommands1.MessageRead(mailbox)
call NxtDirectCommands1.MessageWrite(mailbox,message)
call NxtDirectCommands1.PlaySoundFile(fileName)
call NxtDirectCommands1.PlayTone(frequencyHz,durationMs)
call NxtDirectCommands1.ResetInputScaledValue(sensorPortLetter)
call NxtDirectCommands1.ResetMotorPosition(motorPortLetter,relative)
call NxtDirectCommands1.SetBrickName(name)
call NxtDirectCommands1.SetInputMode(sensorPortLetter,sensorType,sensorMode)
call NxtDirectCommands1.SetOutputState(motorPortLetter,power,mode,regulationMode,turnRatio,runState,tachoLimit)
call NxtDirectCommands1.StartProgram(programName)
call NxtDirectCommands1.StopProgram()
call NxtDirectCommands1.StopSoundPlayback()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**

### Events

None

### Methods

- **DeleteFile(fileName) (method)**: Delete a file on the robot.
- **DownloadFile(source,destination) (method)**: Download a file to the robot.

See [`MediaUtil`’s `determineMediaSource`](#MediaUtil.determineMediaSource) for information about what a path can be.

- **GetBatteryLevel() (method returns number)**: Get the battery level for the robot. Returns the voltage in millivolts.
- **GetBrickName() (method returns text)**: Get the brick name of the robot.
- **GetCurrentProgramName() (method returns text)**: Get the name of currently running program on the robot.
- **GetFirmwareVersion() (method returns list)**: Get the firmware and protocol version numbers for the robot as a list where the first element is the firmware version number and the second element is the protocol version number.
- **GetInputValues(sensorPortLetter) (method returns list)**: Reads the values of an input sensor on the robot. Assumes sensor type has been configured via SetInputMode.
- **GetOutputState(motorPortLetter) (method returns list)**: Reads the output state of a motor on the robot.
- **KeepAlive() (method returns number)**: Keep Alive. Returns the current sleep time limit in milliseconds.
- **ListFiles(wildcard) (method returns list)**: Returns a list containing the names of matching files found on the robot.
- **LsGetStatus(sensorPortLetter) (method returns number)**: Returns the count of available bytes to read.
- **LsRead(sensorPortLetter) (method returns list)**: Reads unsigned low speed data from an input sensor on the robot. Assumes sensor type has been configured via SetInputMode.
- **LsWrite(sensorPortLetter,list,rxDataLength) (method)**: Writes low speed data to an input sensor on the robot. Assumes sensor type has been configured via SetInputMode.
- **MessageRead(mailbox) (method returns text)**: Read a message from a mailbox (1-10) on the robot.
- **MessageWrite(mailbox,message) (method)**: Write a message to a mailbox (1-10) on the robot.
- **PlaySoundFile(fileName) (method)**: Play a sound file on the robot.
- **PlayTone(frequencyHz,durationMs) (method)**: Make the robot play a tone.
- **ResetInputScaledValue(sensorPortLetter) (method)**: Reset the scaled value of an input sensor on the robot.
- **ResetMotorPosition(motorPortLetter,relative) (method)**: Reset motor position.
- **SetBrickName(name) (method)**: Set the brick name of the robot.
- **SetInputMode(sensorPortLetter,sensorType,sensorMode) (method)**: Configure an input sensor on the robot.
- **SetOutputState(motorPortLetter,power,mode,regulationMode,turnRatio,runState,tachoLimit) (method)**: Sets the output state of a motor on the robot.
- **StartProgram(programName) (method)**: Start execution of a previously downloaded program on the robot.
- **StopProgram() (method)**: Stop execution of the currently running program on the robot.
- **StopSoundPlayback() (method)**: Stop sound playback.

## NxtDrive

A component that provides a high-level interface to a LEGO MINDSTORMS NXT robot, with functions that can move and turn the robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtDrive(
  Name: "NxtDrive1",
  BluetoothClient: "",
  DriveMotors: "CB",
  StopBeforeDisconnect: true,
  WheelDiameter: 4.32,
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
NxtDrive1.BluetoothClient = "Updated"    // setter
value = NxtDrive1.BluetoothClient    // getter
```

Methods:

```ai2
call NxtDrive1.MoveBackward(power,distance)
call NxtDrive1.MoveBackwardIndefinitely(power)
call NxtDrive1.MoveForward(power,distance)
call NxtDrive1.MoveForwardIndefinitely(power)
call NxtDrive1.Stop()
call NxtDrive1.TurnClockwiseIndefinitely(power)
call NxtDrive1.TurnCounterClockwiseIndefinitely(power)
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **DriveMotors (text)**: Specifies the motor ports that are used for driving.
- **StopBeforeDisconnect (boolean)**: Specifies whether to stop the drive motors before disconnecting.
- **WheelDiameter (number)**: Returns the diameter of the wheels used for driving.

### Events

None

### Methods

- **MoveBackward(power,distance) (method)**: Move the robot backward the given distance, with the specified percentage of maximum power, by powering both drive motors backward.
- **MoveBackwardIndefinitely(power) (method)**: Move the robot backward indefinitely, with the specified percentage of maximum power, by powering both drive motors backward.
- **MoveForward(power,distance) (method)**: Move the robot forward the given distance, with the specified percentage of maximum power, by powering both drive motors forward.
- **MoveForwardIndefinitely(power) (method)**: Move the robot forward indefinitely, with the specified percentage of maximum power, by powering both drive motors forward.
- **Stop() (method)**: Stop the drive motors of the robot.
- **TurnClockwiseIndefinitely(power) (method)**: Turn the robot clockwise indefinitely, with the specified percentage of maximum power, by powering the left drive motor forward and the right drive motor backward.
- **TurnCounterClockwiseIndefinitely(power) (method)**: Turn the robot counterclockwise indefinitely, with the specified percentage of maximum power, by powering the right drive motor forward and the left drive motor backward.

## NxtLightSensor

A component that provides a high-level interface to a light sensor on a LEGO MINDSTORMS NXT robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtLightSensor(
  Name: "NxtLightSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 256,
  GenerateLight: false,
  SensorPort: 3,
  TopOfRange: 767,
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
NxtLightSensor1.AboveRangeEventEnabled = true    // setter
value = NxtLightSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when NxtLightSensor1.AboveRange { /* ... */ }
when NxtLightSensor1.BelowRange { /* ... */ }
when NxtLightSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call NxtLightSensor1.GetLightLevel()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the light level goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the light level goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **GenerateLight (boolean)**: Specifies whether the light sensor should generate light.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be specified in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the light level goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Light level has gone above the range.
- **BelowRange()**: Light level has gone below the range.
- **WithinRange()**: Light level has gone within the range.

### Methods

- **GetLightLevel() (method returns number)**: Returns the current light level as a value between 0 and 1023, or -1 if the light level can not be read.

## NxtSoundSensor

A component that provides a high-level interface to a sound sensor on a LEGO MINDSTORMS NXT robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtSoundSensor(
  Name: "NxtSoundSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 256,
  SensorPort: 2,
  TopOfRange: 767,
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
NxtSoundSensor1.AboveRangeEventEnabled = true    // setter
value = NxtSoundSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when NxtSoundSensor1.AboveRange { /* ... */ }
when NxtSoundSensor1.BelowRange { /* ... */ }
when NxtSoundSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call NxtSoundSensor1.GetSoundLevel()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the sound level goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the sound level goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the sound level goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Sound level has gone above the range.
- **BelowRange()**: Sound level has gone below the range.
- **WithinRange()**: Sound level has gone within the range.

### Methods

- **GetSoundLevel() (method returns number)**: Returns the current sound level as a value between 0 and 1023, or -1 if the sound level can not be read.

## NxtTouchSensor

A component that provides a high-level interface to a touch sensor on a LEGO MINDSTORMS NXT robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtTouchSensor(
  Name: "NxtTouchSensor1",
  BluetoothClient: "",
  PressedEventEnabled: false,
  ReleasedEventEnabled: false,
  SensorPort: 1,
)
```

Property get/set in blocks (for example `BluetoothClient`; block properties are validated against the descriptor):

```ai2
NxtTouchSensor1.BluetoothClient = "Updated"    // setter
value = NxtTouchSensor1.BluetoothClient    // getter
```

Events:

```ai2
when NxtTouchSensor1.Pressed { /* ... */ }
when NxtTouchSensor1.Released { /* ... */ }
```

Methods:

```ai2
result = call NxtTouchSensor1.IsPressed()
```

### Properties

- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **PressedEventEnabled (boolean)**: Specifies whether the Pressed event should fire when the touch sensor is pressed.
- **ReleasedEventEnabled (boolean)**: Specifies whether the Released event should fire when the touch sensor is released.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**

### Events

- **Pressed()**: Touch sensor has been pressed.
- **Released()**: Touch sensor has been released.

### Methods

- **IsPressed() (method returns boolean)**: Returns true if the touch sensor is pressed.

## NxtUltrasonicSensor

A component that provides a high-level interface to an ultrasonic sensor on a LEGO MINDSTORMS NXT robot.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NxtUltrasonicSensor(
  Name: "NxtUltrasonicSensor1",
  AboveRangeEventEnabled: false,
  BelowRangeEventEnabled: false,
  BluetoothClient: "",
  BottomOfRange: 30,
  SensorPort: 4,
  TopOfRange: 90,
  WithinRangeEventEnabled: false,
)
```

Property get/set in blocks (for example `AboveRangeEventEnabled`; block properties are validated against the descriptor):

```ai2
NxtUltrasonicSensor1.AboveRangeEventEnabled = true    // setter
value = NxtUltrasonicSensor1.AboveRangeEventEnabled    // getter
```

Events:

```ai2
when NxtUltrasonicSensor1.AboveRange { /* ... */ }
when NxtUltrasonicSensor1.BelowRange { /* ... */ }
when NxtUltrasonicSensor1.WithinRange { /* ... */ }
```

Methods:

```ai2
result = call NxtUltrasonicSensor1.GetDistance()
```

### Properties

- **AboveRangeEventEnabled (boolean)**: Specifies whether the AboveRange event should fire when the distance goes above the TopOfRange.
- **BelowRangeEventEnabled (boolean)**: Specifies whether the BelowRange event should fire when the distance goes below the BottomOfRange.
- **BluetoothClient (component)**: Specifies the BluetoothClient component that should be used for communication. **Must be set in the Designer.**
- **BottomOfRange (number)**: Specifies the bottom of the range used for the BelowRange, WithinRange, and AboveRange events.
- **SensorPort (text)**: Specifies the sensor port that the sensor is connected to. **Must be set in the Designer.**
- **TopOfRange (number)**: Specifies the top of the range used for the BelowRange, WithinRange, and AboveRange events.
- **WithinRangeEventEnabled (boolean)**: Specifies whether the WithinRange event should fire when the distance goes between the BottomOfRange and the TopOfRange.

### Events

- **AboveRange()**: Distance has gone above the range.
- **BelowRange()**: Distance has gone below the range.
- **WithinRange()**: Distance has gone within the range.

### Methods

- **GetDistance() (method returns number)**: Returns the current distance in centimeters as a value between 0 and 254, or -1 if the distance can not be read.
