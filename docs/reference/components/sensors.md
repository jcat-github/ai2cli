# Sensors

> Source: <https://ai2a.appinventor.mit.edu/reference/components/sensors.html>

[« Back to index](index.md)

Table of Contents:

- [AccelerometerSensor](#AccelerometerSensor)
- [BarcodeScanner](#BarcodeScanner)
- [Barometer](#Barometer)
- [Clock](#Clock)
- [GyroscopeSensor](#GyroscopeSensor)
- [Hygrometer](#Hygrometer)
- [LightSensor](#LightSensor)
- [LocationSensor](#LocationSensor)
- [MagneticFieldSensor](#MagneticFieldSensor)
- [NearField](#NearField)
- [OrientationSensor](#OrientationSensor)
- [Pedometer](#Pedometer)
- [ProximitySensor](#ProximitySensor)
- [Thermometer](#Thermometer)

## AccelerometerSensor

Non-visible component that can detect shaking and measure acceleration approximately in three dimensions using SI units (m/s<sup>2</sup>). The components are:

- **xAccel**: 0 when the phone is at rest on a flat surface, positive when the phone is tilted to the right (i.e., its left side is raised), and negative when the phone is tilted to the left (i.e., its right size is raised).
- **yAccel**: 0 when the phone is at rest on a flat surface, positive when its bottom is raised, and negative when its top is raised.
- **zAccel**: Equal to -9.8 (earth’s gravity in meters per second per second when the device is at rest parallel to the ground with the display facing up, 0 when perpendicular to the ground, and +9.8 when facing down. The value can also be affected by accelerating it with or against gravity.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
AccelerometerSensor(
  Name: "AccelerometerSensor1",
  Enabled: true,
  LegacyMode: false,
  MinimumInterval: 400,
  Sensitivity: 2,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
AccelerometerSensor1.Enabled = true    // setter
value = AccelerometerSensor1.Enabled    // getter
```

Events:

```ai2
when AccelerometerSensor1.AccelerationChanged(xAccel, yAccel, zAccel) { /* ... */ }
when AccelerometerSensor1.Shaking { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Returns whether the `AccelerometerSensor` hardware is available on the device.
- **Enabled (boolean)**: Specifies whether the sensor should generate events. If `true` , the sensor will generate events. Otherwise, no events are generated even if the device is accelerated or shaken.
- **LegacyMode (boolean do)**: Prior to the release that added this property the AccelerometerSensor component passed through sensor values directly as received from the Android system. However these values do not compensate for tablets that default to Landscape mode, requiring the MIT App Inventor programmer to compensate. However compensating would result in incorrect results in Portrait mode devices such as phones. We now detect Landscape mode tablets and perform the compensation. However if your project is already compensating for the change, you will now get incorrect results. Although our preferred solution is for you to update your project, you can also just set this property to “true” and our compensation code will be deactivated. Note: We recommend that you update your project as we may remove this property in a future release.
- **MinimumInterval (number)**: Specifies the minimum interval required between back-to-back [`Shaking`](#AccelerometerSensor.Shaking) events, in milliseconds. Once the phone starts being shaken, all further [`Shaking`](#AccelerometerSensor.Shaking) events will be ignored until the interval has elapsed.
- **Sensitivity (number)**: Specifies the sensitivity of the accelerometer. Valid values are: `1` (weak), `2` (moderate), and `3` (strong).
- **XAccel (number ro bo)**: Returns the acceleration in the X-dimension in SI units (m/s²). The sensor must be enabled to return meaningful values.
- **YAccel (number ro bo)**: Returns the acceleration in the Y-dimension in SI units (m/s²). The sensor must be enabled to return meaningful values.
- **ZAccel (number ro bo)**: Returns the acceleration in the Z-dimension in SI units (m/s²). The sensor must be enabled to return meaningful values.

### Events

- **AccelerationChanged(xAccel,yAccel,zAccel)**: Indicates the acceleration changed in the X, Y, and/or Z dimensions.
- **Shaking()**: Indicates the device started being shaken or continues to be shaken.

### Methods

None

## BarcodeScanner

Component for scanning a QR code and getting back the resulting string.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
BarcodeScanner(
  Name: "BarcodeScanner1",
  UseExternalScanner: true,
)
```

Property get/set in blocks (for example `UseExternalScanner`; block properties are validated against the descriptor):

```ai2
BarcodeScanner1.UseExternalScanner = true    // setter
value = BarcodeScanner1.UseExternalScanner    // getter
```

Events:

```ai2
when BarcodeScanner1.AfterScan(result) { /* ... */ }
```

Methods:

```ai2
call BarcodeScanner1.DoScan()
```

### Properties

- **Result (text ro bo)**: Gets the text result of the previous scan.
- **UseExternalScanner (boolean)**: Set whether or not you wish to use an External Scanning program such as Bar Code Scanner. If false a version of ZXing integrated into App Inventor will be used.

### Events

- **AfterScan(result)**: Indicates that the scanner has read a (text) result and provides the result

### Methods

- **DoScan() (method)**: Begins a barcode scan, using the camera. When the scan is complete, the AfterScan event will be raised.

## Barometer

Physical world component that can measure the ambient air pressure if supported by the hardware.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Barometer(
  Name: "Barometer1",
  Enabled: true,
  RefreshTime: 1000,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
Barometer1.Enabled = true    // setter
value = Barometer1.Enabled    // getter
```

Events:

```ai2
when Barometer1.AirPressureChanged(pressure) { /* ... */ }
```

### Properties

- **AirPressure (number ro bo)**: The atmospheric pressure in hPa (millibar), if the sensor is available and enabled.
- **Available (boolean ro bo)**: Specifies whether or not the device has the hardware to support the `Barometer` component.
- **Enabled (boolean)**: Specifies whether the sensor should generate events. If `true` , the sensor will generate events. Otherwise, no events are generated.
- **RefreshTime (number)**: The requested minimum time in milliseconds between changes in readings being reported. Android is not guaranteed to honor the request. Setting this property has no effect on pre-Gingerbread devices.

### Events

- **AirPressureChanged(pressure)**: Called when a change is detected in the air pressure (provided in hPa).

### Methods

None

## Clock

Non-visible component that provides the instant in time using the internal clock on the phone. It can fire a timer at regularly set intervals and perform time calculations, manipulations, and conversions.

Operations on dates and times, such as from [`DatePicker`](userinterface.md) and [`TimePicker`](userinterface.md), are accomplished through methods in Clock. Date and Time are represented as InstantInTime and Duration.

- **Instant**: consists of Year, Month, DayOfMnoth, Hour, Minute, and SEcond. An instant can be created using the [`MakeInstant`](#Clock.MakeInstant), [`MakeInstantFromMillis`](#Clock.MakeInstantFromMillis) and [`MakeInstantFromParts`](#Clock.MakeInstantFromParts) methods.
- **Duration**: time in milliseconds elapsed between instants. Duration can be obtained by the [`Duration`](#Clock.Duration) method.

Instants are assumed to be in the device’s local time zone. When they are converted to or from milliseconds, the milliseconds for a given Instance are calculated from January 1, 1970 in UTC (Greenwich Mean Time).

Methods to convert an Instant to text are also available. Acceptable patterns are empty string, `MM/dd/YYYY HH:mm:ss a`, or `MMM d, yyyy HH:mm`. The empty string will provide the default format, which is `"MMM d, yyyy HH:mm:ss a"` for [`FormatDateTime`](#Clock.FormatDateTime), `"MMM d, yyyy"` for [`FormatDate`](#Clock.FormatDate). To see all possible formats, please see [here](https://docs.oracle.com/javase/7/docs/api/java/text/SimpleDateFormat.html).

A note on combining date and time: In order to combine the date from one Instant and the time from another, for example from a [`DatePicker`](userinterface.md) and [`TimePicker`](userinterface.md), extract the parts as text and use the text to create a new Instant. For example:

_[image: Example code blocks to combine date and time picker data]_

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Clock(
  Name: "Clock1",
  TimerAlwaysFires: true,
  TimerEnabled: true,
  TimerInterval: 1000,
)
```

Property get/set in blocks (for example `TimerAlwaysFires`; block properties are validated against the descriptor):

```ai2
Clock1.TimerAlwaysFires = true    // setter
value = Clock1.TimerAlwaysFires    // getter
```

Events:

```ai2
when Clock1.Timer { /* ... */ }
```

Methods:

```ai2
result = call Clock1.AddDays(instant,quantity)
result = call Clock1.AddDuration(instant,quantity)
result = call Clock1.AddHours(instant,quantity)
result = call Clock1.AddMinutes(instant,quantity)
result = call Clock1.AddMonths(instant,quantity)
result = call Clock1.AddSeconds(instant,quantity)
result = call Clock1.AddWeeks(instant,quantity)
result = call Clock1.AddYears(instant,quantity)
result = call Clock1.DayOfMonth(instant)
result = call Clock1.Duration(start,end)
result = call Clock1.DurationToDays(duration)
result = call Clock1.DurationToHours(duration)
result = call Clock1.DurationToMinutes(duration)
result = call Clock1.DurationToSeconds(duration)
result = call Clock1.DurationToWeeks(duration)
result = call Clock1.FormatDate(instant,pattern)
result = call Clock1.FormatDateTime(instant,pattern)
result = call Clock1.FormatTime(instant)
result = call Clock1.GetMillis(instant)
result = call Clock1.Hour(instant)
result = call Clock1.MakeDate(year,month,day)
result = call Clock1.MakeInstant(from)
result = call Clock1.MakeInstantFromMillis(millis)
result = call Clock1.MakeInstantFromParts(year,month,day,hour,minute,second)
result = call Clock1.MakeTime(hour,minute,second)
result = call Clock1.Minute(instant)
result = call Clock1.Month(instant)
result = call Clock1.MonthName(instant)
result = call Clock1.Now()
result = call Clock1.Second(instant)
result = call Clock1.SystemTime()
result = call Clock1.Weekday(instant)
result = call Clock1.WeekdayName(instant)
result = call Clock1.Year(instant)
```

### Properties

- **TimerAlwaysFires (boolean)**: Will fire even when application is not showing on the screen if true
- **TimerEnabled (boolean)**: Specifies whether the [`Timer`](#Clock.Timer) event should run.
- **TimerInterval (number)**: Specifies the interval between subsequent [`Timer`](#Clock.Timer) events. **Note**: Drift may occur over time and that the system may not honor the timing specified here if the app or another process on the phone is busy.

### Events

- **Timer()**: The Timer event runs when the timer has gone off.

### Methods

- **AddDays(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some days after the given instant.
- **AddDuration(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some duration after the argument
- **AddHours(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some hours after the given instant.
- **AddMinutes(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some minutes after the given instant.
- **AddMonths(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some months after the given instant.
- **AddSeconds(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some seconds after the given instant.
- **AddWeeks(instant,quantity) (method returns InstantInTime)**: Returns An instant in time some weeks after the given instant.
- **AddYears(instant,quantity) (method returns InstantInTime)**: Returns an instant in time some years after the given instant.
- **DayOfMonth(instant) (method returns number)**: Returns the day of the month.
- **Duration(start,end) (method returns number)**: Returns the milliseconds by which end follows start (+ or -)
- **DurationToDays(duration) (method returns number)**: Returns the duration converted from milliseconds to days.
- **DurationToHours(duration) (method returns number)**: Returns the duration converted from milliseconds to hours.
- **DurationToMinutes(duration) (method returns number)**: Returns the duration converted from milliseconds to minutes.
- **DurationToSeconds(duration) (method returns number)**: Returns the duration converted from milliseconds to seconds.
- **DurationToWeeks(duration) (method returns number)**: Returns the duration converted from milliseconds to weeks.
- **FormatDate(instant,pattern) (method returns text)**: Converts and formats an instant into a string of date with the specified pattern. To learn more about valid patterns, please see [SimpleDateFormat](https://developer.android.com/reference/java/text/SimpleDateFormat) .
- **FormatDateTime(instant,pattern) (method returns text)**: Converts and formats an instant into a string of date and time with the specified pattern. To learn more about valid patterns, please see [SimpleDateFormat](https://developer.android.com/reference/java/text/SimpleDateFormat) .
- **FormatTime(instant) (method returns text)**: Converts and formats the given instant into a string with the specified pattern. To learn more about valid patterns, please see [SimpleDateFormat](https://developer.android.com/reference/java/text/SimpleDateFormat) .
- **GetMillis(instant) (method returns number)**: Returns the instant in time measured as milliseconds since 1970.
- **Hour(instant) (method returns number)**: Returns the hours for the given date.
- **MakeDate(year,month,day) (method returns InstantInTime)**: Returns an instant in time specified by year, month, date in UTC. Valid values for the month field are 1-12 and 1-31 for the day field.
- **MakeInstant(from) (method returns InstantInTime)**: Returns an instant in time specified by MM/dd/YYYY hh:mm:ss or MM/dd/YYYY or hh:mm.
- **MakeInstantFromMillis(millis) (method returns InstantInTime)**: Returns an instant in time specified by the milliseconds since 1970 in UTC.
- **MakeInstantFromParts(year,month,day,hour,minute,second) (method returns InstantInTime)**: Returns an instant in time specified by year, month, date, hour, minute, second in UTC.
- **MakeTime(hour,minute,second) (method returns InstantInTime)**: Returns an instant in time specified by hour, minute, second in UTC.
- **Minute(instant) (method returns number)**: Returns the minutes for the given date.
- **Month(instant) (method returns number)**: Returns the number of the month for the given instant.
- **MonthName(instant) (method returns text)**: Returns the name of the month for the given instant.
- **Now() (method returns InstantInTime)**: Returns the current instant in time read from phone’s clock.
- **Second(instant) (method returns number)**: Returns the seconds for the given instant.
- **SystemTime() (method returns number)**: Returns the phone’s internal time.
- **Weekday(instant) (method returns number)**: Returns the weekday for the given instant.
- **WeekdayName(instant) (method returns text)**: Returns the name of the weekday for the given instant.
- **Year(instant) (method returns number)**: Returns the year of the given instant.

## GyroscopeSensor

Component providing data from the device’s gyroscope sensor.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
GyroscopeSensor(
  Name: "GyroscopeSensor1",
  Enabled: true,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
GyroscopeSensor1.Enabled = true    // setter
value = GyroscopeSensor1.Enabled    // getter
```

Events:

```ai2
when GyroscopeSensor1.GyroscopeChanged(xAngularVelocity, yAngularVelocity, zAngularVelocity, timestamp) { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Indicates whether a gyroscope sensor is available.
- **Enabled (boolean)**: Enabled property getter method.
- **XAngularVelocity (number ro bo)**: The angular velocity around the X axis, in degrees per second.
- **YAngularVelocity (number ro bo)**: The angular velocity around the Y axis, in degrees per second.
- **ZAngularVelocity (number ro bo)**: The angular velocity around the Z axis, in degrees per second.

### Events

- **GyroscopeChanged(xAngularVelocity,yAngularVelocity,zAngularVelocity,timestamp)**: Indicates that the gyroscope sensor data has changed. The timestamp parameter is the time in nanoseconds at which the event occurred.

### Methods

None

## Hygrometer

Physical world component that can measure the relative ambient air humidity if supported by the hardware.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Hygrometer(
  Name: "Hygrometer1",
  Enabled: true,
  RefreshTime: 1000,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
Hygrometer1.Enabled = true    // setter
value = Hygrometer1.Enabled    // getter
```

Events:

```ai2
when Hygrometer1.HumidityChanged(humidity) { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Specifies whether or not the device has the hardware to support the `Hygrometer` component.
- **Enabled (boolean)**: Specifies whether the sensor should generate events. If `true` , the sensor will generate events. Otherwise, no events are generated.
- **Humidity (number ro bo)**: Returns the relative ambient humidity as a percentage. The sensor must be enabled and available to return meaningful values.
- **RefreshTime (number)**: The requested minimum time in milliseconds between changes in readings being reported. Android is not guaranteed to honor the request. Setting this property has no effect on pre-Gingerbread devices.

### Events

- **HumidityChanged(humidity)**: Indicates the relative humidity changed.

### Methods

None

## LightSensor

Physical world component that can measure the light level.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
LightSensor(
  Name: "LightSensor1",
  Enabled: true,
  RefreshTime: 1000,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
LightSensor1.Enabled = true    // setter
value = LightSensor1.Enabled    // getter
```

Events:

```ai2
when LightSensor1.LightChanged(lux) { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Specifies whether or not the device has the hardware to support the `LightSensor` component.
- **AverageLux (number ro bo)**: Returns the brightness in lux by averaging the previous 10 measured values. The sensor must be enabled and available to return meaningful values.
- **Enabled (boolean)**: Specifies whether the sensor should generate events. If `true` , the sensor will generate events. Otherwise, no events are generated.
- **Lux (number ro bo)**: Returns the last measured brightness in lux. The sensor must be enabled and available to return meaningful values.
- **RefreshTime (number)**: The requested minimum time in milliseconds between changes in readings being reported. Android is not guaranteed to honor the request. Setting this property has no effect on pre-Gingerbread devices.

### Events

- **LightChanged(lux)**: Indicates the light level changed.

### Methods

None

## LocationSensor

Non-visible component providing location information, including [`Latitude`](#LocationSensor.Latitude), [`Longitude`](#LocationSensor.Longitude), [`Altitude`](#LocationSensor.Altitude) (if supported by the device), speed (if supported by the device), and address. This can also perform “geocoding”, converting a given address (not necessarily the current one) to a latitude (with the [`LatitudeFromAddress`](#LocationSensor.LatitudeFromAddress) method) and a longitude (with the [`LongitudeFromAddress`](#LocationSensor.LongitudeFromAddress) method).

In order to function, the component must have its [`Enabled`](#LocationSensor.Enabled) property set to `true`, and the device must have location sensing enabled through wireless networks or GPS satellites (if outdoors).

Location information might not be immediately available when an app starts. You’ll have to wait a short time for a location provider to be found and used, or wait for the [`LocationChanged`](#LocationSensor.LocationChanged) event.

The emulator does not emulate sensors on all devices. Code should be tested on a physical device.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
LocationSensor(
  Name: "LocationSensor1",
  DistanceInterval: 5,
  Enabled: true,
  TimeInterval: 60000,
)
```

Property get/set in blocks (for example `DistanceInterval`; block properties are validated against the descriptor):

```ai2
LocationSensor1.DistanceInterval = 42    // setter
value = LocationSensor1.DistanceInterval    // getter
```

Events:

```ai2
when LocationSensor1.GotAddress(address) { /* ... */ }
when LocationSensor1.GotLocationFromAddress(address, latitude, longitude) { /* ... */ }
when LocationSensor1.LocationChanged(latitude, longitude, altitude, speed) { /* ... */ }
when LocationSensor1.StatusChanged(provider, status) { /* ... */ }
```

Methods:

```ai2
call LocationSensor1.Geocode(address)
result = call LocationSensor1.LatitudeFromAddress(locationName)
result = call LocationSensor1.LongitudeFromAddress(locationName)
call LocationSensor1.ReverseGeocode(latitude,longitude)
```

### Properties

- **Accuracy (number ro bo)**: The `LocationSensor` will be able to locate the device with a varying degree of confidence, based on the quality of satellite, cell towers, and other data used to estimate location. The `Accuracy` value is the radius in meters around the sensor’s detected location. The device has a 68% chance to be located within this radius. More precise location detection will result in a smaller accuracy number, which allows the app to have more confidence where the device is actually located. If the accuracy is not known, the return value is 0.0
- **Altitude (number ro bo)**: Altitude of the device measured in meters, if available. Altitude is measured from the [World Geodetic System 84 reference ellipsoid](https://gisgeography.com/wgs84-world-geodetic-system/), not sea level. Note that it is difficult for devices to accurately sense altitude. Altitude reported on a phone/tablet can easily be off by 30 meters or more.
- **AvailableProviders (list ro bo)**: List of available service providers, such as gps or network. This information is provided as a list and in text form.
- **CurrentAddress (text ro bo)**: Physical street address of the device from Google’s map database. The address might not always be available from the provider, and the address reported may not always be of the building where the device is located. If Google has no address information available for a particular location, this will return `No address available`.
- **DistanceInterval (number)**: Determines the minimum distance interval, in meters, that the sensor will try to use for sending out location updates. For example, if this is set to 50, then the sensor will fire a [`LocationChanged`](#LocationSensor.LocationChanged) event only after 50 meters have been traversed. However, the sensor does not guarantee that an update will be received at exactly the distance interval. It may take more than 5 meters to fire an event, for instance. It is also useful to check against [`Accuracy`](#LocationSensor.Accuracy) when using this property. When your device is moving, the accuracy of the detected location is constantly changing.
- **Enabled (boolean)**: If `true` , the `LocationSensor` will attempt to read location information from GPS, WiFi location, or other means available on the device. This setting does not control whether location information is actually available. Device location must be enabled or disabled in the device settings.
- **HasAccuracy (boolean ro bo)**: If `true` , the device can report its accuracy level.
- **HasAltitude (boolean ro bo)**: If `true` , the device can report its altitude.
- **HasLongitudeLatitude (boolean ro bo)**: If `true` , the device can report longitude and latitude. It is always the case that either both or neither are.
- **LastTimestamp (number ro bo)**: The time at which the most recent location was measured, in milliseconds since January 1, 1970 UTC. The device may report a cached location, for example when the app starts, so this can be older than the time the [`LocationChanged`](#LocationSensor.LocationChanged) event fired. Subtract it from [`Clock.SystemTime`](#Clock.SystemTime) to get the age of the location in milliseconds and ignore locations that are too old for your app. If no location has been received, the return value is 0.
- **Latitude (number ro bo)**: The most recently available latitude value in degrees reported to 5 decimal places. If no value is available, 0 will be returned. Latitude is a value between 90 (north) and -90 (south), where 0 marks the Equator.
- **Longitude (number ro bo)**: The most recent available longitude value in degrees reported to 5 decimal places. If no value is available, 0 will be returned. Longitude is a value between 180 (east) and -180 (west), where 0 marks the Prime Meridian.
- **ProviderLocked (boolean bo)**: The device will not change the service provider. It is possible for a device to switch service providers when the current provider is unable to provide adequate location information. `ProviderLocked` is a Boolean value: true/false. Set to `true` to prevent providers from changing. Set to `false` to allow for automatic switching when necessary.
- **ProviderName (text bo)**: The current service provider. The provider will most likely be either GPS or network.
- **TimeInterval (number)**: Determines the minimum time interval, in milliseconds, that the sensor will try to use for sending out location updates. However, location updates will only be received when the location of the phone actually changes, and use of the specified time interval is not guaranteed. For example, if 30000 is used as the time interval, location updates will never be fired sooner than 30000ms, but they may be fired anytime after. Values smaller than 30000ms (30 seconds) are not practical for most devices. Small values may drain battery and overwork the GPS.

### Events

- **GotAddress(address)**: Reports the address in response to a ReverseGeocode request.
- **GotLocationFromAddress(address,latitude,longitude)**: Reports the latitude and longitude in response to a Geocode request.
- **LocationChanged(latitude,longitude,altitude,speed)**: Indicates that a new location has been detected. Speed is reported in meters/second Other values match their properties.
- **StatusChanged(provider,status)**: Indicates that the status of the location provider service has changed, such as when a provider is lost or a new provider starts being used.

### Methods

- **Geocode(address) (method)**: Converts an address into a latitude and longitude through the GotLocationFromAddress event.
- **LatitudeFromAddress(locationName) (method returns number)**: Derives latitude from the given `locationName` .
- **LongitudeFromAddress(locationName) (method returns number)**: Derives longitude from the given `locationName` .
- **ReverseGeocode(latitude,longitude) (method)**: Determines the address associated with the given latitude and and reports it through the GotAddress event.

## MagneticFieldSensor

Component for MagneticFieldSensor

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
MagneticFieldSensor(
  Name: "MagneticFieldSensor1",
  Enabled: true,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
MagneticFieldSensor1.Enabled = true    // setter
value = MagneticFieldSensor1.Enabled    // getter
```

Events:

```ai2
when MagneticFieldSensor1.MagneticChanged(xStrength, yStrength, zStrength, absoluteStrength) { /* ... */ }
```

### Properties

- **AbsoluteStrength (number ro bo)**: Indicates the absolute strength of the field.
- **Available (boolean ro bo)**: Indicates that there is a magnetic field sensor in the device and it is available.
- **Enabled (boolean)**: Indicates whether or not the magnetic field sensor is enabled and working.
- **MaximumRange (number ro bo)**: Indicates the maximum range the magnetic sensor can reach.
- **XStrength (number ro bo)**: Indicates the field’s strength in the X-axis.
- **YStrength (number ro bo)**: Indicates the field’s strength in the Y-axis.
- **ZStrength (number ro bo)**: Indicates the field’s strength in the Z-axis.

### Events

- **MagneticChanged(xStrength,yStrength,zStrength,absoluteStrength)**: Triggers when magnetic field has changed, setting the new values in parameters.

### Methods

None

## NearField

Non-visible component to provide NFC capabilities. For now this component supports the reading and writing of text tags only (if supported by the device).

In order to read and write text tags, the component must have its [`ReadMode`](#NearField.ReadMode) property set to `true` or `false` respectively.

**Note:** This component will only work on Screen1 of any App Inventor app.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
NearField(
  Name: "NearField1",
  ReadMode: true,
)
```

Property get/set in blocks (for example `ReadMode`; block properties are validated against the descriptor):

```ai2
NearField1.ReadMode = true    // setter
value = NearField1.ReadMode    // getter
```

Events:

```ai2
when NearField1.TagRead(message) { /* ... */ }
when NearField1.TagWritten { /* ... */ }
```

### Properties

- **LastMessage (text ro bo)**: Returns the content of the most recently received tag.
- **ReadMode (boolean)**: Specifies whether the NFC hardware should operate in read mode ( `true` ) or write mode ( `false` ).
- **TextToWrite (text bo)**: Specifies the content that will be written to the tag when in write mode. This method has no effect if [`ReadMode`](#NearField.ReadMode) is `true` .
- **WriteType (number ro bo)**: Returns the write type for the NFC component. For this version of the component, it is always `1` .

### Events

- **TagRead(message)**: Indicates that a new tag has been detected. Currently this is only a plain text tag, as specified in the manifest.
- **TagWritten()**: Indicates that a tag has come into range of the NFC sensor and has been written.

### Methods

None

## OrientationSensor

Use an orientation sensor component to determine the phone’s spatial orientation.

An orientation sensor is a non-visible component that reports the following three values, in degrees:

- **Roll** : 0 degree when the device is level, increasing to 90 degrees as the device is tilted up onto its left side, and decreasing to −90 degrees when the device is tilted up onto its right side.
- **Pitch** : 0 degree when the device is level, increasing to 90 degrees as the device is tilted so its top is pointing down, then decreasing to 0 degree as it gets turned over. Similarly, as the device is tilted so its bottom points down, pitch decreases to −90 degrees, then increases to 0 degree as it gets turned all the way over.
- **Azimuth** : 0 degree when the top of the device is pointing north, 90 degrees when it is pointing east, 180 degrees when it is pointing south, 270 degrees when it is pointing west, etc.

These measurements assume that the device itself is not moving.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
OrientationSensor(
  Name: "OrientationSensor1",
  Enabled: true,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
OrientationSensor1.Enabled = true    // setter
value = OrientationSensor1.Enabled    // getter
```

Events:

```ai2
when OrientationSensor1.OrientationChanged(azimuth, pitch, roll) { /* ... */ }
```

### Properties

- **Angle (number ro bo)**: Returns an angle that tells the direction in which the device is tiled. That is, it tells the direction of the force that would be felt by a ball rolling on the surface of the device.
- **Available (boolean ro bo)**: Indicates whether the orientation sensor is present on the device.
- **Azimuth (number ro bo)**: Returns the azimuth angle of the device. To return meaningful values the sensor must be enabled.
- **Enabled (boolean)**: Specifies whether the orientation sensor is enabled.
- **Magnitude (number ro bo)**: Returns a number between 0 and 1 indicating how much the device is tilted. It gives the magnitude of the force that would be felt by a ball rolling on the surface of the device. For the angle of tilt, use [`Angle`](#OrientationSensor.Angle) .
- **Pitch (number ro bo)**: Returns the pitch angle of the device. To return meaningful values the sensor must be enabled.
- **Roll (number ro bo)**: Returns the roll angle of the device. To return meaningful values the sensor must be enabled.

### Events

- **OrientationChanged(azimuth,pitch,roll)**: The `OrientationChanged` event handler is run when the orientation has changed.

### Methods

None

## Pedometer

This component keeps count of steps using the accelerometer.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Pedometer(
  Name: "Pedometer1",
  StopDetectionTimeout: 2000,
  StrideLength: 0.73,
)
```

Property get/set in blocks (for example `CalibrateStrideLength`; block properties are validated against the descriptor):

```ai2
Pedometer1.CalibrateStrideLength = true    // setter
value = Pedometer1.CalibrateStrideLength    // getter
```

Events:

```ai2
when Pedometer1.CalibrationFailed { /* ... */ }
when Pedometer1.GPSAvailable { /* ... */ }
when Pedometer1.GPSLost { /* ... */ }
when Pedometer1.SimpleStep(simpleSteps, distance) { /* ... */ }
when Pedometer1.StartedMoving { /* ... */ }
when Pedometer1.StoppedMoving { /* ... */ }
when Pedometer1.WalkStep(walkSteps, distance) { /* ... */ }
```

Methods:

```ai2
call Pedometer1.Pause()
call Pedometer1.Reset()
call Pedometer1.Resume()
call Pedometer1.Save()
call Pedometer1.Start()
call Pedometer1.Stop()
```

### Properties

- **Distance (number ro bo)**: Returns the approximate distance traveled in meters.
- **ElapsedTime (number ro bo)**: Returns the time elapsed in milliseconds since the pedometer has started.
- **SimpleSteps (number ro bo)**: Returns the number of simple steps taken since the pedometer has started.
- **StopDetectionTimeout (number)**: Returns the duration of idleness (no steps detected) after which to go into a “stopped” state.
- **StrideLength (number)**: Returns the current estimate of stride length in meters, if calibrated, or returns the default (0.73 m) otherwise.
- **WalkSteps (number ro bo)**: Returns the number of walk steps taken since the pedometer has started.

### Events

- **SimpleStep(simpleSteps,distance)**: This event is run when a raw step is detected.
- **WalkStep(walkSteps,distance)**: This event is run when a walking step is detected. A walking step is a step that appears to be involved in forward motion.

### Methods

- **Reset() (method)**: Resets the step counter, distance measure and time running.
- **Save() (method)**: Saves the pedometer state to the phone. Permits permits accumulation of steps and distance between invocations of an App that uses the pedometer. Different Apps will have their own saved state.
- **Start() (method)**: Starts the pedometer.
- **Stop() (method)**: Stops the pedometer.

## ProximitySensor

A sensor component that can measure the proximity of an object (in cm) relative to the view screen of a device. This sensor is typically used to determine whether a handset is being held up to a persons ear; i.e. lets you determine how far away an object is from a device. Many devices return the absolute distance, in cm, but some return only near and far values. In this case, the sensor usually reports its maximum range value in the far state and a lesser value in the near state. It reports the following value:

- **Distance**: The distance from the object to the device

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
ProximitySensor(
  Name: "ProximitySensor1",
  Enabled: true,
  KeepRunningWhenOnPause: false,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
ProximitySensor1.Enabled = true    // setter
value = ProximitySensor1.Enabled    // getter
```

Events:

```ai2
when ProximitySensor1.ProximityChanged(distance) { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Reports whether or not the device has a proximity sensor.
- **Distance (number ro bo)**: Returns the distance from the object to the device. The sensor must be enabled to return meaningful values.
- **Enabled (boolean)**: If true, the sensor will generate events. Otherwise, no events are generated.
- **KeepRunningWhenOnPause (boolean)**: Returns value of keepRunningWhenOnPause.
- **MaximumRange (number ro bo)**: Determines a sensor’s maximum range. Some proximity sensors return binary values that represent “near” or “far.” In this case, the sensor usually reports its maximum range value in the far state and a lesser value in the near state. Typically, the far value is a value > 5 cm, but this can vary from sensor to sensor.

### Events

- **ProximityChanged(distance)**: Triggered when distance (in cm) of the object to the device changes.

### Methods

None

## Thermometer

Physical world component that can measure the ambient air temperature if supported by the hardware.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Thermometer(
  Name: "Thermometer1",
  Enabled: true,
  RefreshTime: 1000,
)
```

Property get/set in blocks (for example `Enabled`; block properties are validated against the descriptor):

```ai2
Thermometer1.Enabled = true    // setter
value = Thermometer1.Enabled    // getter
```

Events:

```ai2
when Thermometer1.TemperatureChanged(temperature) { /* ... */ }
```

### Properties

- **Available (boolean ro bo)**: Specifies whether or not the device has the hardware to support the `Thermometer` component.
- **Enabled (boolean)**: Specifies whether the sensor should generate events. If `true` , the sensor will generate events. Otherwise, no events are generated.
- **RefreshTime (number)**: The requested minimum time in milliseconds between changes in readings being reported. Android is not guaranteed to honor the request. Setting this property has no effect on pre-Gingerbread devices.
- **Temperature (number ro bo)**: Returns the temperature in degrees Celsius. The sensor must be enabled and available to return meaningful values.

### Events

- **TemperatureChanged(temperature)**: Indicates a change of temperature, provided in degrees Celsius.

### Methods

None
