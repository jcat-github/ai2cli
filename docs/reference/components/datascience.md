# Data Science

> Source: <https://ai2a.appinventor.mit.edu/reference/components/datascience.html>

[« Back to index](index.md)

Table of Contents:

- [AnomalyDetection](#AnomalyDetection)
- [Regression](#Regression)

## AnomalyDetection

A data science component to apply different anomaly detection models. The component only needs a data source to apply the model on.

The anomaly detection models only return a list of anomalies. ChartData2D component is needed to highlight the anomalies on a chart

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
AnomalyDetection(
  Name: "AnomalyDetection1",
)
```

Methods:

```ai2
result = call AnomalyDetection1.CleanData(anomaly,xList,yList)
result = call AnomalyDetection1.DetectAnomalies(dataList,threshold)
result = call AnomalyDetection1.DetectAnomaliesInChartData(chartData,threshold)
```

### Properties

None

### Events

None

### Methods

- **CleanData(anomaly,xList,yList) (method returns list)**: Given a single anomaly: [(anomaly index, anomaly value)]

1. Iterate over the xList and delete value at anomaly index
2. Iterate over the yList and delete the value at anomaly index with the same value as anomaly value
3. combine the xList and yList after modification in a list of x and y pairs

We assume x and y lists are the same size and are ordered.

- **DetectAnomalies(dataList,threshold) (method returns list)**: Calculates the mean and standard deviation of the data, and then checks each data point’s Z-score against the threshold. If a data point’s Z-score is greater than the threshold, the data point is labeled as anomaly.
- **DetectAnomaliesInChartData(chartData,threshold) (method returns list)**: Detects anomalies in the given chart data object by comparing Y values to the threshold based on their standard deviation to the mean.

## Regression

A data science component to apply different regression models. The component only requires a data source to apply the model on.

The component is only responsible for the statistical calculations and provides the following properties for line of best fit: “slope”, “Yintercept”, “correlation coefficient”, and “predictions”

To draw the line of best fit use the drawing block in ChartData2D component

### DSL syntax

Component declaration (all properties from **Properties** below are valid as `Property: value`; `Name` sets the instance name):

```ai2
// inside a screen Screen1(...) { ... } component tree
Regression(
  Name: "Regression1",
)
```

Methods:

```ai2
result = call Regression1.CalculateLineOfBestFitValue(xList,yList,value)
```

### Properties

None

### Events

None

### Methods

- **CalculateLineOfBestFitValue(xList,yList,value) (method returns any)**: Returns one of the Line of Best Fit values. A value could be “slope”, “Yintercept”, “correlation coefficient”, “predictions” or a dictionary when AllValues is specified.
