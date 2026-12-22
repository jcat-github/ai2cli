# Maps

> Source: <https://ai2a.appinventor.mit.edu/reference/components/maps.html>

[« Back to index](index.md)

Table of Contents:

- [Circle](#Circle)
- [FeatureCollection](#FeatureCollection)
- [LineString](#LineString)
- [Map](#Map)
- [Marker](#Marker)
- [Navigation](#Navigation)
- [Polygon](#Polygon)
- [Rectangle](#Rectangle)

## Circle

The `Circle` component visualizes a circle of a given [`Radius`](#Circle.Radius), in meters, centered at a [`Latitude`](#Circle.Latitude) and [`Longitude`](#Circle.Longitude). The `Circle`’s appearance cnn be customized using properties such as [`FillColor`](#Circle.FillColor), [`StrokeColor`](#Circle.StrokeColor), and [`StrokeWidth`](#Circle.StrokeWidth).

The `Circle` component can also be used to implement features such as geofencing, a mechanism where the user’s presence within an area is used to trigger other behaviors. Using the [`DistanceToPoint`](#Circle.DistanceToPoint) method combined with the [`LocationSensor`](sensors.md), you can determine whether a user’s location is inside or outside of the `Circle`. You can use this feature to trigger additional actions.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Circle(
  Name: "Circle1",
  Description: "",
  Draggable: false,
  EnableInfobox: false,
  FillColor: #FFFF0000,
  FillOpacity: 1.0,
  Latitude: 0,
  Longitude: 0,
  Radius: 0,
  StrokeColor: #FF000000,
  StrokeOpacity: 1.0,
  StrokeWidth: 1,
  Title: "",
  Visible: true,
)
```

Property get/set in blocks (for example `Description`; block properties are validated against the descriptor):

```ai2
Circle1.Description = "Updated"    // setter
value = Circle1.Description    // getter
```

Events:

```ai2
when Circle1.Click { /* ... */ }
when Circle1.Drag { /* ... */ }
when Circle1.LongClick { /* ... */ }
when Circle1.StartDrag { /* ... */ }
when Circle1.StopDrag { /* ... */ }
```

Methods:

```ai2
result = call Circle1.DistanceToFeature(mapFeature,centroids)
result = call Circle1.DistanceToPoint(latitude,longitude,centroid)
call Circle1.HideInfobox()
call Circle1.SetLocation(latitude,longitude)
call Circle1.ShowInfobox()
```

### Properties

- **Description (text)**: Sets or gets the description displayed in the info window. The info window appears when the user taps on the `Circle` .
- **Draggable (boolean)**: Sets or gets whether or not the user can drag a map feature. This feature is accessed by long-pressing and then dragging the `Circle` to a new location.
- **EnableInfobox (boolean)**: Enables or disables the infobox window display when the user taps the `Circle` .
- **FillColor (color)**: Sets or gets the color used to fill in the `Circle` .
- **FillOpacity (number)**: Sets or gets the opacity of the color used to fill the `Circle` . A value of 0.0 will be completely invisible and a value of 1.0 will be completely opaque.
- **Latitude (number)**: Sets or gets the latitude of the center of the circle, in degrees. Positive values represent north of the equator and negative values represent south of the equator. To update the latitude and longitude simultaneously, use the [`SetLocation`](#Circle.SetLocation) method.
- **Longitude (number)**: Sets or gets the longitude of the center of the circle, in degrees. Positive values represent east of the prime meridian and negative values represent west of the prime meridian. To update the latitude and longitude simultaneously, use the [`SetLocation`](#Circle.SetLocation) method.
- **Radius (number)**: Sets or gets the radius of the circle, in meters.
- **StrokeColor (color)**: Sets or gets the color used to outline the `Circle` .
- **StrokeOpacity (number)**: Sets or gets the opacity of the outline of the `Circle` . A value of 0.0 will be invisible and a value of 1.0 will be opaque.
- **StrokeWidth (number)**: Sets or gets the width of the stroke used to outline the `Circle` .
- **Title (text)**: Sets or gets the title displayed in the info window that appears when the user clicks on the map feature.
- **Type (text ro bo)**: Returns the type of the feature. For Circles, this returns MapFeature.Circle (“Circle”).
- **Visible (boolean)**: Specifies whether the `Circle` should be visible on the screen. Value is `true` if the `Circle` is showing and `false` if hidden.

### Events

- **Click()**: The `Click` event runs when the user taps on the `Circle` .
- **Drag()**: The `Drag` event runs in response to position updates of the `Circle` as the user drags it.
- **LongClick()**: The `LongClick` event runs when the user presses and holds the `Circle` and then releases it. This event will only trigger if [`Draggable`](#Circle.Draggable) is `false` because it uses the same gesture as [`StartDrag`](#Circle.StartDrag) .
- **StartDrag()**: The `StartDrag` event runs when the user presses and holds the `Circle` and then proceeds to move their finger on the screen. It will be followed by the [`Drag`](#Circle.Drag) and [`StopDrag`](#Circle.StopDrag) events.
- **StopDrag()**: The `StopDrag` event runs when the user releases the `Circle` at the end of a drag.

### Methods

- **DistanceToFeature(mapFeature,centroids) (method returns number)**: Computes the distance between the `Circle` and the given `mapFeature` . If `centroids` is `true` , the computation is done between the centroids of the two features. Otherwise, the distance will be computed between the two features based on the closest points. Further, when `centroids` is `false` , this method will return 0 if the `Circle` intersects or contains the `mapFeature` . If an error occurs, this method will return -1.
- **DistanceToPoint(latitude,longitude,centroid) (method returns number)**: Computes the distance between the `Circle` and the given `latitude` and `longitude` . If `centroids` is `true` , the distance is computed from the center of the `Circle` to the given point. Otherwise, the distance is computed from the closest point on the `Circle` to the given point. Further, this method will return 0 if `centroids` is `false` and the point is in the `Circle` . If an error occurs, -1 will be returned.
- **HideInfobox() (method)**: Hides the `Circle` ’s info box if it is visible. Otherwise, no action is taken.
- **SetLocation(latitude,longitude) (method)**: Moves the center of the `Circle` to the given `latitude` and `longitude` . This method is more efficient than setting [`Latitude`](#Circle.Latitude) and [`Longitude`](#Circle.Longitude) separately.
- **ShowInfobox() (method)**: Shows the info box for the `Circle` if it is not visible. Otherwise, this method has no effect. This method can be used to show the info box even if [`EnableInfobox`](#Circle.EnableInfobox) is false.

## FeatureCollection

A `FeatureCollection` groups one or more map features together. Any events that occur on a feature in the collection will also trigger the corresponding event in the collection component. `FeatureCollection`s can be loaded from external resources to populate [`Map`](#Map)s with content. GeoJSON is the only format supported at this time.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
FeatureCollection(
  Name: "FeatureCollection1",
  FeaturesFromGeoJSON: "",
  Left: 0,
  Source: "",
  Top: 0,
  Visible: true,
)
```

Property get/set in blocks (for example `Features`; block properties are validated against the descriptor):

```ai2
FeatureCollection1.Features = "Updated"    // setter
value = FeatureCollection1.Features    // getter
```

Events:

```ai2
when FeatureCollection1.FeatureClick(feature) { /* ... */ }
when FeatureCollection1.FeatureDrag(feature) { /* ... */ }
when FeatureCollection1.FeatureLongClick(feature) { /* ... */ }
when FeatureCollection1.FeatureStartDrag(feature) { /* ... */ }
when FeatureCollection1.FeatureStopDrag(feature) { /* ... */ }
when FeatureCollection1.GotFeatures(url, features) { /* ... */ }
when FeatureCollection1.LoadError(url, responseCode, errorMessage) { /* ... */ }
```

Methods:

```ai2
result = call FeatureCollection1.FeatureFromDescription(description)
call FeatureCollection1.LoadFromURL(url)
```

### Properties

- **Features (list bo)**: Gets the list of features attached to the `FeatureCollection` (without regard to the value of the feature’s `Visible` property). This list also includes any features created on the `FeatureCollection` by calls to [`FeatureFromDescription`](#FeatureCollection.FeatureFromDescription) .
- **FeaturesFromGeoJSON (text wo)**: Populates the feature collection from a string containing GeoJSON content. Given the size of such strings, it is recommended to load the feature collection from assets or the web using the [`Source`](#FeatureCollection.Source) property.
- **Height (number bo)**: Specifies the `FeatureCollection` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `FeatureCollection` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **Source (text ro)**: Specifies the source URL used to populate the feature collection. If the feature collection was not loaded from a URL, this will be the empty string.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **Visible (boolean)**: Specifies whether the `FeatureCollection` should be visible on the screen. Value is `true` if the `FeatureCollection` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `FeatureCollection` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `FeatureCollection` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **FeatureClick(feature)**: When a feature is clicked, the parent `FeatureCollection` will also receive a `FeatureClick` event. The `feature` parameter indicates which child feature was clicked. This event is run *after* the `Click` event on the corresponding feature and after the `when any ... Click` event if one is provided.
- **FeatureDrag(feature)**: When the user drags a feature, the parent `FeatureCollection` will also receive a `FeatureDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `Drag` event on the corresponding feature and after the `when any ... Drag` event if one is provided.
- **FeatureLongClick(feature)**: When a feature is long-clicked, the parent `FeatureCollection` will also receive a `FeatureLongClick` event. The `feature` parameter indicates which child feature was long-clicked. This event is run *after* the `LongClick` event on the corresponding feature and after the `when any ... LongClick` event if one is provided.
- **FeatureStartDrag(feature)**: When the user starts dragging a feature, the parent `FeatureCollection` will also receive a `FeatureStartDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `StartDrag` event on the corresponding feature and after the `when any ... StartDrag` event if one is provided.
- **FeatureStopDrag(feature)**: When the user stops dragging a feature, the parent `FeatureCollection` will also receive a `FeatureStopDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `StopDrag` event on the corresponding feature and after the `when any ... StopDrag` event if one is provided.
- **GotFeatures(url,features)**: The `GotFeatures` event is run when when a feature collection is successfully read from the given `url` . The `features` parameter will be a list of feature descriptions that can be converted into components using the [`FeatureFromDescription`](#FeatureCollection.FeatureFromDescription) method.
- **LoadError(url,responseCode,errorMessage)**: The `LoadError` event is run when an error occurs while processing a feature collection document at the given `url` . The `responseCode` parameter will contain an HTTP status code and the `errorMessage` parameter will contain a detailed error message.

### Methods

- **FeatureFromDescription(description) (method returns any)**: Converts a feature description into an App Inventor map feature. Points are converted into [`Marker`](#Marker) components, LineStrings are converted into [`LineString`](#LineString) components, and Polygons (and MultiPolygons) are converted into [`Polygon`](#Polygon) components. If the feature has properties, they will be mapped into App Inventor properties using the following mapping: - description becomes `Description` - draggable becomes `Draggable` - infobox becomes `EnableInfobox` - fill becomes `FillColor` - fill-opacity becomes `FillOpacity` - image becomes `ImageAsset` - stroke becomes `StrokeColor` - stroke-opacity becomes `StrokeOpacity` - stroke-width becomes `StrokeWidth` - title becomes `Title` - visible becomes `Visible`
- **LoadFromURL(url) (method)**: Loads a feature collection in GeoJSON format from the given `url` . On success, the event [`GotFeatures`](#FeatureCollection.GotFeatures) will be raised with the given `url` and a list of `feature` s parsed from the GeoJSON as a list of (key, value) pairs. On failure, the [`LoadError`](#FeatureCollection.LoadError) event will be raised with any applicable HTTP response code and error message.

## LineString

`LineString` is a component for drawing an open, continuous sequence of lines on a `Map`. To add new points to a `LineString` in the designer, drag the midpoint of any segment away from the line to introduce a new vertex. Move a vertex by clicking and dragging the vertex to a new location. Clicking on a vertex will delete the vertex, unless only two remain.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
LineString(
  Name: "LineString1",
  Description: "",
  Draggable: false,
  EnableInfobox: false,
  PointsFromString: "",
  StrokeColor: #FF000000,
  StrokeOpacity: 1.0,
  StrokeWidth: 3,
  Title: "",
  Visible: true,
)
```

Property get/set in blocks (for example `Description`; block properties are validated against the descriptor):

```ai2
LineString1.Description = "Updated"    // setter
value = LineString1.Description    // getter
```

Events:

```ai2
when LineString1.Click { /* ... */ }
when LineString1.Drag { /* ... */ }
when LineString1.LongClick { /* ... */ }
when LineString1.StartDrag { /* ... */ }
when LineString1.StopDrag { /* ... */ }
```

Methods:

```ai2
result = call LineString1.DistanceToFeature(mapFeature,centroids)
result = call LineString1.DistanceToPoint(latitude,longitude,centroid)
call LineString1.HideInfobox()
call LineString1.ShowInfobox()
```

### Properties

- **Description (text)**: Sets or gets the description displayed in the info window. The info window appears when the user taps on the `LineString` .
- **Draggable (boolean)**: Sets or gets whether or not the user can drag a map feature. This feature is accessed by long-pressing and then dragging the `LineString` to a new location.
- **EnableInfobox (boolean)**: Enables or disables the infobox window display when the user taps the `LineString` .
- **Points (list bo)**: The list of points, as pairs of latitudes and longitudes, in the `LineString` .
- **PointsFromString (text wo)**: Set the points of the LineString from a specially-coded character string of the form: [[latitude1, longitude1], [latitude2, longitude2], …]
- **StrokeColor (color)**: Sets or gets the color used to outline the `LineString` .
- **StrokeOpacity (number)**: Sets or gets the opacity of the outline of the `LineString` . A value of 0.0 will be invisible and a value of 1.0 will be opaque.
- **StrokeWidth (number)**: Sets or gets the width of the stroke used to outline the `LineString` .
- **Title (text)**: Sets or gets the title displayed in the info window that appears when the user clicks on the map feature.
- **Type (text ro bo)**: Returns the type of the map feature. For LineString, this returns MapFeature.LineString (“LineString”).
- **Visible (boolean)**: Specifies whether the `LineString` should be visible on the screen. Value is `true` if the `LineString` is showing and `false` if hidden.

### Events

- **Click()**: The `Click` event runs when the user taps on the `LineString` .
- **Drag()**: The `Drag` event runs in response to position updates of the `LineString` as the user drags it.
- **LongClick()**: The `LongClick` event runs when the user presses and holds the `LineString` and then releases it. This event will only trigger if [`Draggable`](#LineString.Draggable) is `false` because it uses the same gesture as [`StartDrag`](#LineString.StartDrag) .
- **StartDrag()**: The `StartDrag` event runs when the user presses and holds the `LineString` and then proceeds to move their finger on the screen. It will be followed by the [`Drag`](#LineString.Drag) and [`StopDrag`](#LineString.StopDrag) events.
- **StopDrag()**: The `StopDrag` event runs when the user releases the `LineString` at the end of a drag.

### Methods

- **DistanceToFeature(mapFeature,centroids) (method returns number)**: Computes the distance between the `LineString` and the given `mapFeature` . If `centroids` is `true` , the computation is done between the centroids of the two features. Otherwise, the distance will be computed between the two features based on the closest points. Further, when `centroids` is `false` , this method will return 0 if the `LineString` intersects or contains the `mapFeature` . If an error occurs, this method will return -1.
- **DistanceToPoint(latitude,longitude,centroid) (method returns number)**: Computes the distance between the `LineString` and the given `latitude` and `longitude` . If `centroids` is `true` , the distance is computed from the center of the `LineString` to the given point. Otherwise, the distance is computed from the closest point on the `LineString` to the given point. Further, this method will return 0 if `centroids` is `false` and the point is in the `LineString` . If an error occurs, -1 will be returned.
- **HideInfobox() (method)**: Hides the `LineString` ’s info box if it is visible. Otherwise, no action is taken.
- **ShowInfobox() (method)**: Shows the info box for the `LineString` if it is not visible. Otherwise, this method has no effect. This method can be used to show the info box even if [`EnableInfobox`](#LineString.EnableInfobox) is false.

## Map

A two-dimensional container that renders map tiles in the background and allows for multiple [`Marker`](#Marker) elements to identify points on the map. Map tiles are supplied by OpenStreetMap contributors and the the United States Geological Survey, or a custom basemap URL can be provided.

The `Map` component provides three utilities for manipulating its boundaries with App Inventor. First, a locking mechanism is provided to allow the map to be moved relative to other components on the Screen. Second, when unlocked, the user can pan the `Map` to any location. At this new location, the "Set Initial Boundary" button can be pressed to save the current `Map` coordinates to its properties. Lastly, if the `Map` is moved to a different location, for example to add [`Marker`](#Marker)s off-screen, then the "Reset Map to Initial Bounds" button can be used to re-center the `Map` at the starting location.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Map(
  Name: "Map1",
  CenterFromString: "42.359144, -71.093612",
  CustomUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  EnablePan: true,
  EnableRotation: false,
  EnableZoom: true,
  Left: 0,
  LocationSensor: "",
  MapType: 1,
  Rotation: 0.0,
  ScaleUnits: 1,
  ShowCompass: false,
  ShowScale: false,
  ShowUser: false,
  ShowZoom: false,
  Top: 0,
  Visible: true,
  ZoomLevel: 13,
)
```

Property get/set in blocks (for example `BoundingBox`; block properties are validated against the descriptor):

```ai2
Map1.BoundingBox = "Updated"    // setter
value = Map1.BoundingBox    // getter
```

Events:

```ai2
when Map1.BoundsChange { /* ... */ }
when Map1.DoubleTapAtPoint(latitude, longitude) { /* ... */ }
when Map1.FeatureClick(feature) { /* ... */ }
when Map1.FeatureDrag(feature) { /* ... */ }
when Map1.FeatureLongClick(feature) { /* ... */ }
when Map1.FeatureStartDrag(feature) { /* ... */ }
when Map1.FeatureStopDrag(feature) { /* ... */ }
when Map1.GotFeatures(url, features) { /* ... */ }
when Map1.InvalidPoint(message) { /* ... */ }
when Map1.LoadError(url, responseCode, errorMessage) { /* ... */ }
when Map1.LongPressAtPoint(latitude, longitude) { /* ... */ }
when Map1.Ready { /* ... */ }
when Map1.TapAtPoint(latitude, longitude) { /* ... */ }
when Map1.ZoomChange { /* ... */ }
```

Methods:

```ai2
result = call Map1.CreateMarker(latitude,longitude)
result = call Map1.FeatureFromDescription(description)
call Map1.LoadFromURL(url)
call Map1.PanTo(latitude,longitude,zoom)
call Map1.Save(path)
```

### Properties

- **BoundingBox (list bo)**: Sets or gets the current boundary for the map’s drawn view. The value is a list of lists containing the northwest and southeast coordinates of the current view in the form `((North West) (South East))` .
- **CenterFromString (text wo)**: Set the initial center coordinate of the map. The value is specified as a comma-separated pair of decimal latitude and longitude coordinates, for example, `42.359144, -71.093612` . In blocks code, it is recommended for performance reasons to use [`PanTo`](#Map.PanTo) with numerical latitude and longitude rather than convert to the string representation for use with this property.
- **CustomUrl (text)**: Update the custom URL of the base tile layer in use by the map. e.g. https://tile.openstreetmap.org/{z}/{x}/{y}.png e.g. https://example.com/geoserver/gwc/service/tms/1.0.0/workspace:layername
- **EnablePan (boolean)**: Enables or disables the ability of the user to move the Map.
- **EnableRotation (boolean)**: Enables or disables the two-finger rotation gesture to rotate the Map.
- **EnableZoom (boolean)**: Enables or disables the two-finger pinch gesture to zoom the Map.
- **Features (list bo)**: Gets the list of features attached to the `Map` (without regard to the value of the feature’s `Visible` property). This list also includes any features created on the `Map` by calls to [`FeatureFromDescription`](#Map.FeatureFromDescription) .
- **Height (number bo)**: Specifies the `Map` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Map` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **Latitude (number ro bo)**: Gets the latitude of the center of the Map. To change the latitude, use the [`PanTo`](#Map.PanTo) method.
- **Left (number)**: Specifies the position of the Left edge of the component relative to an AbsoluteArrangement.
- **LocationSensor (component)**: Uses the provided [`LocationSensor`](sensors.md) for user location data rather than the built-in location provider.
- **Longitude (number ro bo)**: Gets the longitude of the center of the Map. To change the longitude, use the [`PanTo`](#Map.PanTo) method.
- **MapType (number)**: Sets or gets the tile layer used to draw the Map background. Defaults to Roads. Valid values are: 1. Roads 2. Aerial 3. Terrain 4. Custom **Note:** Road layers are provided by OpenStreetMap and aerial and terrain layers are provided by the U.S. Geological Survey.
- **Rotation (number)**: Specifies the rotation of the map in decimal degrees, if any.
- **ScaleUnits (number)**: Specifies the units used for the scale overlay. 1 (the default) will give metric units (km, m) whereas 2 will give imperial units (mi, ft).
- **ShowCompass (boolean)**: Specifies whether to a compass overlay on the Map. The compass will be rotated based on the device’s orientation if a digital compass is present in hardware.
- **ShowScale (boolean)**: Shows a scale reference on the map.
- **ShowUser (boolean)**: Shows or hides an icon indicating the user’s current location on the [`Map`](#Map) . The availability and accuracy of this feature will depend on whether the user has location services enabled and which location providers are available.
- **ShowZoom (boolean)**: Specifies whether to show zoom controls or not.
- **Top (number)**: Specifies the position of the Top edge of the component relative to an AbsoluteArrangement.
- **UserLatitude (number ro bo)**: Returns the user’s latitude if ShowUser is enabled.
- **UserLongitude (number ro bo)**: Returns the user’s longitude if ShowUser is enabled.
- **Visible (boolean)**: Specifies whether the `Map` should be visible on the screen. Value is `true` if the `Map` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Map` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Map` as a percentage of the [`Screen`’s `Width`](userinterface.md) .
- **ZoomLevel (number)**: Specifies the zoom level of the map. Valid values of ZoomLevel are dependent on the tile provider and the latitude and longitude of the map. For example, zoom levels are more constrained over oceans than dense city centers to conserve space for storing tiles, so valid values may be 1-7 over ocean and 1-20 over cities. Tile providers may send warning or error tiles if the zoom level is too great for the server to support.

### Events

- **BoundsChange()**: The `BoundsChange` event runs when the user changes the map bounds, either by zooming, panning, or rotating the view.
- **DoubleTapAtPoint(latitude,longitude)**: The `DoubleTapAtPoint` runs when the user double taps at a point on the map. The tapped location will be reported in map coordinates via the `latitude` and `longitude` parameters.
- **FeatureClick(feature)**: When a feature is clicked, the parent `Map` will also receive a `FeatureClick` event. The `feature` parameter indicates which child feature was clicked. This event is run *after* the `Click` event on the corresponding feature and after the `when any ... Click` event if one is provided.
- **FeatureDrag(feature)**: When the user drags a feature, the parent `Map` will also receive a `FeatureDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `Drag` event on the corresponding feature and after the `when any ... Drag` event if one is provided.
- **FeatureLongClick(feature)**: When a feature is long-clicked, the parent `Map` will also receive a `FeatureLongClick` event. The `feature` parameter indicates which child feature was long-clicked. This event is run *after* the `LongClick` event on the corresponding feature and after the `when any ... LongClick` event if one is provided.
- **FeatureStartDrag(feature)**: When the user starts dragging a feature, the parent `Map` will also receive a `FeatureStartDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `StartDrag` event on the corresponding feature and after the `when any ... StartDrag` event if one is provided.
- **FeatureStopDrag(feature)**: When the user stops dragging a feature, the parent `Map` will also receive a `FeatureStopDrag` event. The `feature` parameter indicates which child feature was dragged. This event is run *after* the `StopDrag` event on the corresponding feature and after the `when any ... StopDrag` event if one is provided.
- **GotFeatures(url,features)**: The `GotFeatures` event is run when a feature collection is successfully read from the given `url` . The `features` parameter will be a list of feature descriptions that can be converted into components using the [`FeatureFromDescription`](#Map.FeatureFromDescription) method.
- **InvalidPoint(message)**: The `InvalidPoint` event runs when the program encounters an invalid point while processing geographical data. Points are considered invalid when the latitude or longitude for the point is outside the acceptable range ( `[-90, 90]` and `[-180, 180]` , respectively). The `message` parameter will contain an explanation for the error.
- **LoadError(url,responseCode,errorMessage)**: The `LoadError` event is run when an error occurs while processing a feature collection document at the given `url` . The `responseCode` parameter will contain an HTTP status code and the `errorMessage` parameter will contain a detailed error message.
- **LongPressAtPoint(latitude,longitude)**: The `LongPressAtPoint` runs when the user long-presses at a point on the map without moving their finger (which would trigger a drag). The location of the long-press will be reported in map coordinates via the `latitude` and `longitude` parameters.
- **Ready()**: The `Ready` event runs once the `Map` has been initialized and is ready for user interaction.
- **TapAtPoint(latitude,longitude)**: The `TapAtPoint` runs when the user taps at a point on the map. The tapped location will be reported in map coordinates via the `latitude` and `longitude` parameters.
- **ZoomChange()**: The `ZoomChange` event runs when the user has changed the zoom level of the map, such as by pinching or double-tapping to zoom.

### Methods

- **CreateMarker(latitude,longitude) (method returns component)**: Creates a new [`Marker`](#Marker) on the `Map` at the specified `latitude` and `longitude` .
- **FeatureFromDescription(description) (method returns any)**: Converts a feature description into an App Inventor map feature. Points are converted into [`Marker`](#Marker) components, LineStrings are converted into [`LineString`](#LineString) components, and Polygons (and MultiPolygons) are converted into [`Polygon`](#Polygon) components. If the feature has properties, they will be mapped into App Inventor properties using the following mapping: - description becomes `Description` - draggable becomes `Draggable` - infobox becomes `EnableInfobox` - fill becomes `FillColor` - fill-opacity becomes `FillOpacity` - image becomes `ImageAsset` - stroke becomes `StrokeColor` - stroke-opacity becomes `StrokeOpacity` - stroke-width becomes `StrokeWidth` - title becomes `Title` - visible becomes `Visible`
- **LoadFromURL(url) (method)**: Loads a feature collection in GeoJSON format from the given `url` . On success, the event [`GotFeatures`](#Map.GotFeatures) will be raised with the given `url` and a list of `feature` s parsed from the GeoJSON as a list of (key, value) pairs. On failure, the [`LoadError`](#Map.LoadError) event will be raised with any applicable HTTP response code and error message.
- **PanTo(latitude,longitude,zoom) (method)**: Pans the map center to the given latitude and longitude and adjust the zoom level to the specified zoom.
- **Save(path) (method)**: Saves the features on the `Map` as a GeoJSON file at the specified path.

## Marker

The `Marker` component indicates points on a [`Map`](#Map), such as buildings or other points of interest. `Marker`s can be customized in many ways, such as using custom images from the app’s assets or by changing the `Marker` [`FillColor`](#Marker.FillColor). `Marker`s can also be created dynamically by calling the [`Map`’s `CreateMarker`](#Map.CreateMarker) method and configured using the [“Any Component”](https://ai2a.appinventor.mit.edu/reference/other/any-component-blocks.html) blocks.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Marker(
  Name: "Marker1",
  AnchorHorizontal: 3,
  AnchorVertical: 3,
  Description: "",
  Draggable: false,
  EnableInfobox: false,
  FillColor: #FFFF0000,
  FillOpacity: 1.0,
  ImageAsset: "",
  Latitude: 0,
  Longitude: 0,
  StrokeColor: #FF000000,
  StrokeOpacity: 1.0,
  StrokeWidth: 1,
  Title: "",
  Visible: true,
)
```

Property get/set in blocks (for example `AnchorHorizontal`; block properties are validated against the descriptor):

```ai2
Marker1.AnchorHorizontal = 42    // setter
value = Marker1.AnchorHorizontal    // getter
```

Events:

```ai2
when Marker1.Click { /* ... */ }
when Marker1.Drag { /* ... */ }
when Marker1.LongClick { /* ... */ }
when Marker1.StartDrag { /* ... */ }
when Marker1.StopDrag { /* ... */ }
```

Methods:

```ai2
result = call Marker1.BearingToFeature(mapFeature,centroids)
result = call Marker1.BearingToPoint(latitude,longitude)
result = call Marker1.DistanceToFeature(mapFeature,centroids)
result = call Marker1.DistanceToPoint(latitude,longitude)
call Marker1.HideInfobox()
call Marker1.SetLocation(latitude,longitude)
call Marker1.ShowInfobox()
```

### Properties

- **AnchorHorizontal (number)**: Sets or gets the horizontal offset of the `Marker` center relative to its image. Valid values are: `1` (Left), `2` (Right), or `3` (Center).
- **AnchorVertical (number)**: Sets or gets the vertical offset of the `Marker` center relative to its image. Valid values are: `1` (Top), `2` (Center), or `3` (Bottom).
- **Description (text)**: Sets or gets the description displayed in the info window. The info window appears when the user taps on the `Marker` .
- **Draggable (boolean)**: Sets or gets whether or not the user can drag a map feature. This feature is accessed by long-pressing and then dragging the `Marker` to a new location.
- **EnableInfobox (boolean)**: Enables or disables the infobox window display when the user taps the `Marker` .
- **FillColor (color)**: Sets or gets the color used to fill in the `Marker` .
- **FillOpacity (number)**: Sets or gets the opacity of the color used to fill the `Marker` . A value of 0.0 will be completely invisible and a value of 1.0 will be completely opaque.
- **Height (number bo)**: Specifies the `Marker` ’s vertical height, measured in pixels.
- **HeightPercent (number wo bo)**: Specifies the `Marker` ’s vertical height as a percentage of the [`Screen`’s `Height`](userinterface.md) .
- **ImageAsset (text)**: Specifies the image shown for the `Marker` . If set to the empty string “”, then the default marker icon will be used.
- **Latitude (number)**: Sets or gets the latitude of the `Marker` , in degrees, with positive values representing north of the equator and negative values representing south of the equator. To update the `Latitude` and [`Longitude`](#Marker.Longitude) simultaneously, use the [`SetLocation`](#Marker.SetLocation) method.
- **Longitude (number)**: Sets or gets the longitude of the `Marker` , in degrees, with positive values representing east of the prime meridian and negative values representing west of the prime meridian. To update the [`Latitude`](#Marker.Latitude) and `Longitude` simultaneously, use the [`SetLocation`](#Marker.SetLocation) method.
- **StrokeColor (color)**: Sets or gets the color used to outline the `Marker` .
- **StrokeOpacity (number)**: Sets or gets the opacity of the outline of the `Marker` . A value of 0.0 will be invisible and a value of 1.0 will be opaque.
- **StrokeWidth (number)**: Sets or gets the width of the stroke used to outline the `Marker` .
- **Title (text)**: Sets or gets the title displayed in the info window that appears when the user clicks on the map feature.
- **Type (text ro bo)**: Return the type of the map feature. For Marker, this returns the text “Marker”.
- **Visible (boolean)**: Specifies whether the `Marker` should be visible on the screen. Value is `true` if the `Marker` is showing and `false` if hidden.
- **Width (number bo)**: Specifies the horizontal width of the `Marker` , measured in pixels.
- **WidthPercent (number wo bo)**: Specifies the horizontal width of the `Marker` as a percentage of the [`Screen`’s `Width`](userinterface.md) .

### Events

- **Click()**: The `Click` event runs when the user taps on the `Marker` .
- **Drag()**: The `Drag` event runs in response to position updates of the `Marker` as the user drags it.
- **LongClick()**: The `LongClick` event runs when the user presses and holds the `Marker` and then releases it. This event will only trigger if [`Draggable`](#Marker.Draggable) is `false` because it uses the same gesture as [`StartDrag`](#Marker.StartDrag) .
- **StartDrag()**: The `StartDrag` event runs when the user presses and holds the `Marker` and then proceeds to move their finger on the screen. It will be followed by the [`Drag`](#Marker.Drag) and [`StopDrag`](#Marker.StopDrag) events.
- **StopDrag()**: The `StopDrag` event runs when the user releases the `Marker` at the end of a drag.

### Methods

- **BearingToFeature(mapFeature,centroids) (method returns number)**: Returns the bearing from the `Marker` to the given map feature, in degrees from due north. If the `centroids` parameter is `true` , the bearing will be to the center of the map feature. Otherwise, the bearing will be computed to the point in the feature nearest the `Marker` .
- **BearingToPoint(latitude,longitude) (method returns number)**: Returns the bearing from the `Marker` to the given `latitude` and `longitude` , in degrees from due north.
- **DistanceToFeature(mapFeature,centroids) (method returns number)**: Computes the distance between the `Marker` and the given `mapFeature` . If `centroids` is `true` , the computation is done between the centroids of the two features. Otherwise, the distance will be computed between the two features based on the closest points. Further, when `centroids` is `false` , this method will return 0 if the `Marker` intersects or contains the `mapFeature` . If an error occurs, this method will return -1.
- **DistanceToPoint(latitude,longitude) (method returns number)**: Compute the distance, in meters, between a `Marker` and a `latitude` , `longitude` point.
- **HideInfobox() (method)**: Hides the `Marker` ’s info box if it is visible. Otherwise, no action is taken.
- **SetLocation(latitude,longitude) (method)**: Sets the location of the `Marker` .
- **ShowInfobox() (method)**: Shows the info box for the `Marker` if it is not visible. Otherwise, this method has no effect. This method can be used to show the info box even if [`EnableInfobox`](#Marker.EnableInfobox) is false.

## Navigation

The Navigation component generates directions between two locations using a service called [OpenRouteService](https://openrouteservice.org). You must provide a valid API key from that service in order for this component to work.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Navigation(
  Name: "Navigation1",
  ApiKey: "",
  EndLatitude: 0.0,
  EndLongitude: 0.0,
  Language: "en",
  StartLatitude: 0.0,
  StartLongitude: 0.0,
  TransportationMethod: "foot-walking",
)
```

Property get/set in blocks (for example `EndLatitude`; block properties are validated against the descriptor):

```ai2
Navigation1.EndLatitude = 42    // setter
value = Navigation1.EndLatitude    // getter
```

Events:

```ai2
when Navigation1.GotDirections(directions, points, distance, duration) { /* ... */ }
```

Methods:

```ai2
call Navigation1.RequestDirections()
```

### Properties

- **ApiKey (text wo)**: API Key for Open Route Service. Obtain an API key at https://openrouteservice.org .
- **EndLatitude (number)**: The latitude of the end location.
- **EndLocation (component wo bo)**: Set the end location.
- **EndLongitude (number)**: The longitude of the end location.
- **Language (text)**: The language to use for textual directions. Default is “en” for English.
- **ResponseContent (dictionary ro bo)**: The raw response from the server. This can be used to access more details beyond what the [`GotDirections`](#Navigation.GotDirections) event provides.
- **StartLatitude (number)**: The latitude of the start location.
- **StartLocation (component wo bo)**: Set the start location.
- **StartLongitude (number)**: The longitude of the start location.
- **TransportationMethod (text)**: The transportation method used for determining the route. Valid options are: - `foot-walking`: Route based on walking paths - `driving-car`: Route based on vehicle paths - `cycling-regular`: Route based on bicycle paths - `wheelchair`: Route based on wheelchair accessible paths

### Events

- **GotDirections(directions,points,distance,duration)**: Event indicating that a request has finished and has returned data. The following parameters are provided: - `directions`: A list of text directions, such as “Turn left at Massachusetts Avenue”. - `points`: A list of (latitude, longitude) points that represent the path to take. This can be passed to [`LineString`’s `Points`](#LineString.Points) to draw the line on a [`Map`](#Map). - `distance`: Estimated distance for the route, in meters. - `duration`: Estimated duration for the route, in seconds.

### Methods

- **RequestDirections() (method)**: Request directions from the routing service using the values of [`StartLatitude`](#Navigation.StartLatitude) , [`StartLongitude`](#Navigation.StartLongitude) , [`EndLatitude`](#Navigation.EndLatitude) , and [`EndLongitude`](#Navigation.EndLongitude) . On success, the [`GotDirections`](#Navigation.GotDirections) event block will run. If an error occurs, the error will be reported via the [`Screen's ErrorOccurred`](userinterface.md) event.

## Polygon

`Polygon` encloses an arbitrary 2-dimensional area on a [`Map`](#Map). `Polygon`s can be used for drawing a perimeter, such as a campus, city, or country. `Polygon`s begin as basic triangles. New vertices can be created by dragging the midpoint of a polygon away from the edge. Clicking on a vertex will remove the vertex, but a minimum of 3 vertices must exist at all times.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Polygon(
  Name: "Polygon1",
  Description: "",
  Draggable: false,
  EnableInfobox: false,
  FillColor: #FFFF0000,
  FillOpacity: 1.0,
  HolePointsFromString: "",
  PointsFromString: "",
  StrokeColor: #FF000000,
  StrokeOpacity: 1.0,
  StrokeWidth: 1,
  Title: "",
  Visible: true,
)
```

Property get/set in blocks (for example `Description`; block properties are validated against the descriptor):

```ai2
Polygon1.Description = "Updated"    // setter
value = Polygon1.Description    // getter
```

Events:

```ai2
when Polygon1.Click { /* ... */ }
when Polygon1.Drag { /* ... */ }
when Polygon1.LongClick { /* ... */ }
when Polygon1.StartDrag { /* ... */ }
when Polygon1.StopDrag { /* ... */ }
```

Methods:

```ai2
result = call Polygon1.Centroid()
result = call Polygon1.DistanceToFeature(mapFeature,centroids)
result = call Polygon1.DistanceToPoint(latitude,longitude,centroid)
call Polygon1.HideInfobox()
call Polygon1.ShowInfobox()
```

### Properties

- **Description (text)**: Sets or gets the description displayed in the info window. The info window appears when the user taps on the `Polygon` .
- **Draggable (boolean)**: Sets or gets whether or not the user can drag a map feature. This feature is accessed by long-pressing and then dragging the `Polygon` to a new location.
- **EnableInfobox (boolean)**: Enables or disables the infobox window display when the user taps the `Polygon` .
- **FillColor (color)**: Sets or gets the color used to fill in the `Polygon` .
- **FillOpacity (number)**: Sets or gets the opacity of the color used to fill the `Polygon` . A value of 0.0 will be completely invisible and a value of 1.0 will be completely opaque.
- **HolePoints (list bo)**: Specifies the points of any holes in the `Polygon` . The `HolePoints` property is a list of lists, with each sublist containing `(latitude, longitude)` points representing a hole.
- **HolePointsFromString (text wo)**: Specifies holes in a `Polygon` from a GeoJSON string. In contrast to [`HolePoints`](#Polygon.HolePoints) , the longitude of each point comes before the latitude as stated in the GeoJSON specification.
- **Points (list bo)**: Specifies the Points used for drawing the `Polygon` . The Points are specified as a list of lists containing latitude and longitude values, such as `[[lat1, long1], [lat2, long2], ...]` .
- **PointsFromString (text wo)**: Specifies the points for the `Polygon` from a GeoJSON string. Unlike [`Points`](#Polygon.Points) , this property expects that the longitude comes first in the point rather than the latitude.
- **StrokeColor (color)**: Sets or gets the color used to outline the `Polygon` .
- **StrokeOpacity (number)**: Sets or gets the opacity of the outline of the `Polygon` . A value of 0.0 will be invisible and a value of 1.0 will be opaque.
- **StrokeWidth (number)**: Sets or gets the width of the stroke used to outline the `Polygon` .
- **Title (text)**: Sets or gets the title displayed in the info window that appears when the user clicks on the map feature.
- **Type (text ro bo)**: Returns the type of the feature. For polygons, this returns MapFeature.Polygon (“Polygon”).
- **Visible (boolean)**: Specifies whether the `Polygon` should be visible on the screen. Value is `true` if the `Polygon` is showing and `false` if hidden.

### Events

- **Click()**: The `Click` event runs when the user taps on the `Polygon` .
- **Drag()**: The `Drag` event runs in response to position updates of the `Polygon` as the user drags it.
- **LongClick()**: The `LongClick` event runs when the user presses and holds the `Polygon` and then releases it. This event will only trigger if [`Draggable`](#Polygon.Draggable) is `false` because it uses the same gesture as [`StartDrag`](#Polygon.StartDrag) .
- **StartDrag()**: The `StartDrag` event runs when the user presses and holds the `Polygon` and then proceeds to move their finger on the screen. It will be followed by the [`Drag`](#Polygon.Drag) and [`StopDrag`](#Polygon.StopDrag) events.
- **StopDrag()**: The `StopDrag` event runs when the user releases the `Polygon` at the end of a drag.

### Methods

- **Centroid() (method returns list)**: Gets the centroid of the `Polygon` as a `(latitude, longitude)` pair.
- **DistanceToFeature(mapFeature,centroids) (method returns number)**: Computes the distance between the `Polygon` and the given `mapFeature` . If `centroids` is `true` , the computation is done between the centroids of the two features. Otherwise, the distance will be computed between the two features based on the closest points. Further, when `centroids` is `false` , this method will return 0 if the `Polygon` intersects or contains the `mapFeature` . If an error occurs, this method will return -1.
- **DistanceToPoint(latitude,longitude,centroid) (method returns number)**: Computes the distance between the `Polygon` and the given `latitude` and `longitude` . If `centroids` is `true` , the distance is computed from the center of the `Polygon` to the given point. Otherwise, the distance is computed from the closest point on the `Polygon` to the given point. Further, this method will return 0 if `centroids` is `false` and the point is in the `Polygon` . If an error occurs, -1 will be returned.
- **HideInfobox() (method)**: Hides the `Polygon` ’s info box if it is visible. Otherwise, no action is taken.
- **ShowInfobox() (method)**: Shows the info box for the `Polygon` if it is not visible. Otherwise, this method has no effect. This method can be used to show the info box even if [`EnableInfobox`](#Polygon.EnableInfobox) is false.

## Rectangle

`Rectangle`s are polygons with fixed latitudes and longitudes for the north, south, east, and west boundaries. Moving a vertex of the `Rectangle` updates the appropriate edges accordingly.

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Rectangle(
  Name: "Rectangle1",
  Description: "",
  Draggable: false,
  EastLongitude: 0,
  EnableInfobox: false,
  FillColor: #FFFF0000,
  FillOpacity: 1.0,
  NorthLatitude: 0,
  SouthLatitude: 0,
  StrokeColor: #FF000000,
  StrokeOpacity: 1.0,
  StrokeWidth: 1,
  Title: "",
  Visible: true,
  WestLongitude: 0,
)
```

Property get/set in blocks (for example `Description`; block properties are validated against the descriptor):

```ai2
Rectangle1.Description = "Updated"    // setter
value = Rectangle1.Description    // getter
```

Events:

```ai2
when Rectangle1.Click { /* ... */ }
when Rectangle1.Drag { /* ... */ }
when Rectangle1.LongClick { /* ... */ }
when Rectangle1.StartDrag { /* ... */ }
when Rectangle1.StopDrag { /* ... */ }
```

Methods:

```ai2
result = call Rectangle1.Bounds()
result = call Rectangle1.Center()
result = call Rectangle1.DistanceToFeature(mapFeature,centroids)
result = call Rectangle1.DistanceToPoint(latitude,longitude,centroid)
call Rectangle1.HideInfobox()
call Rectangle1.SetCenter(latitude,longitude)
call Rectangle1.ShowInfobox()
```

### Properties

- **Description (text)**: Sets or gets the description displayed in the info window. The info window appears when the user taps on the `Rectangle` .
- **Draggable (boolean)**: Sets or gets whether or not the user can drag a map feature. This feature is accessed by long-pressing and then dragging the `Rectangle` to a new location.
- **EastLongitude (number)**: Specifies the east-most edge of the `Rectangle` , in decimal degrees east of the prime meridian.
- **EnableInfobox (boolean)**: Enables or disables the infobox window display when the user taps the `Rectangle` .
- **FillColor (color)**: Sets or gets the color used to fill in the `Rectangle` .
- **FillOpacity (number)**: Sets or gets the opacity of the color used to fill the `Rectangle` . A value of 0.0 will be completely invisible and a value of 1.0 will be completely opaque.
- **NorthLatitude (number)**: Specifies the north-most edge of the `Rectangle` , in decimal degrees north of the equator.
- **SouthLatitude (number)**: Specifies the west-most edge of the `Rectangle` , in decimal degrees east of the prime meridian.
- **StrokeColor (color)**: Sets or gets the color used to outline the `Rectangle` .
- **StrokeOpacity (number)**: Sets or gets the opacity of the outline of the `Rectangle` . A value of 0.0 will be invisible and a value of 1.0 will be opaque.
- **StrokeWidth (number)**: Sets or gets the width of the stroke used to outline the `Rectangle` .
- **Title (text)**: Sets or gets the title displayed in the info window that appears when the user clicks on the map feature.
- **Type (text ro bo)**: Returns the type of the feature. For rectangles, this returns MapFeature.Rectangle (“Rectangle”).
- **Visible (boolean)**: Specifies whether the `Rectangle` should be visible on the screen. Value is `true` if the `Rectangle` is showing and `false` if hidden.
- **WestLongitude (number)**: Specifies the south-most edge of the `Rectangle` , in decimal degrees south of the equator.

### Events

- **Click()**: The `Click` event runs when the user taps on the `Rectangle` .
- **Drag()**: The `Drag` event runs in response to position updates of the `Rectangle` as the user drags it.
- **LongClick()**: The `LongClick` event runs when the user presses and holds the `Rectangle` and then releases it. This event will only trigger if [`Draggable`](#Rectangle.Draggable) is `false` because it uses the same gesture as [`StartDrag`](#Rectangle.StartDrag) .
- **StartDrag()**: The `StartDrag` event runs when the user presses and holds the `Rectangle` and then proceeds to move their finger on the screen. It will be followed by the [`Drag`](#Rectangle.Drag) and [`StopDrag`](#Rectangle.StopDrag) events.
- **StopDrag()**: The `StopDrag` event runs when the user releases the `Rectangle` at the end of a drag.

### Methods

- **Bounds() (method returns list)**: Returns the bounding box of the `Rectangle` in the format `((North West) (South East))` .
- **Center() (method returns list)**: Returns the center of the `Rectangle` as a list of the form `(Latitude Longitude)` .
- **DistanceToFeature(mapFeature,centroids) (method returns number)**: Computes the distance between the `Rectangle` and the given `mapFeature` . If `centroids` is `true` , the computation is done between the centroids of the two features. Otherwise, the distance will be computed between the two features based on the closest points. Further, when `centroids` is `false` , this method will return 0 if the `Rectangle` intersects or contains the `mapFeature` . If an error occurs, this method will return -1.
- **DistanceToPoint(latitude,longitude,centroid) (method returns number)**: Computes the distance between the `Rectangle` and the given `latitude` and `longitude` . If `centroids` is `true` , the distance is computed from the center of the `Rectangle` to the given point. Otherwise, the distance is computed from the closest point on the `Rectangle` to the given point. Further, this method will return 0 if `centroids` is `false` and the point is in the `Rectangle` . If an error occurs, -1 will be returned.
- **HideInfobox() (method)**: Hides the `Rectangle` ’s info box if it is visible. Otherwise, no action is taken.
- **SetCenter(latitude,longitude) (method)**: Move the `Rectangle` to be centered on the given `latitude` and `longitude` , attempting to keep the width and height (in meters) as equal as possible adjusting for changes in latitude.
- **ShowInfobox() (method)**: Shows the info box for the `Rectangle` if it is not visible. Otherwise, this method has no effect. This method can be used to show the info box even if [`EnableInfobox`](#Rectangle.EnableInfobox) is false.
