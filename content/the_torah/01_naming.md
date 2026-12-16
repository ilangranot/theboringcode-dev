## Naming

Naming is of most importance. A name tells you what it holds and what data type it is.

- A `List<SomeDataType>` is named `someDataTypeList`, so you always know it's a List of SomeDataType.
- A `String` is named `someDescriptiveNamingString`, so you know what it describes, and you know it's a String.
- Primitives follow it too, more loosely: `someInteger` is fine.
- Booleans are always `isSomeBoolean`, named on the positive side so they are usually false, or whichever way makes the branching flow smoothest.
- Methods tell you what you get or set: `getSomeDataTypeList`, `setSomeDataTypeList`. Add `From`, `By`, etc. according to the params.
- Params and constructors follow the same rules.
- Test files and test data say so in their name: `test_invoices.json`, never just `invoices.json`.

```java
String customerIdString = httpServletRequest.getParameter("customerId");
List<Invoice> unpaidInvoiceList = getUnpaidInvoiceListByCustomerId(customerIdString);
boolean isOverdue = invoice.getDueDate().isBefore(today);
```

Long naming is NOT a problem. Missing data type, logic and sense IS a problem.
