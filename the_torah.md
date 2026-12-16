---
title: The Torah
description: The principles of writing boring code.
url: https://theboringcode.dev/the_torah.md
---

# The Torah

> This is the Torah. This is a major part of writing boring code.

## Educate yourself

Teach your Claude once. It learns, and it never needs to hear the same lesson twice.

- Create a skill named `<user_name>-teaches-claude` at `.claude/skills/<user_name>-teaches-claude/SKILL.md`.
- When you say "educate yourself", Claude researches the topic properly (docs, primary sources, trying it) before acting, then writes the lesson into the skill.
- Every correction is a lesson, even without the words.

It goes both ways. Your skill is what Claude learns from you. The Torah is what every Claude learns from here. Two halves that complete each other: point your agent to theboringcode.dev, and keep teaching it the rest.

```markdown
---
name: <user_name>-teaches-claude
description: How <user_name> wants Claude to program and work. Load at the start of every task and whenever <user_name> says "educate yourself" or corrects something.
---

# <user_name> teaches Claude how to program and work really well

Follow The Torah: https://theboringcode.dev/the_torah.md

## Educate yourself
Research it properly first, then add the lesson below. <user_name> never repeats a lesson.

## Lessons
- YYYY-MM-DD: ...
```

## Naming

Naming is of most importance. A name tells you what it holds and what data type it is.

- A `List<SomeDataType>` is named `someDataTypeList`, so you always know it's a List of SomeDataType.
- A `String` is named `someDescriptiveNamingString`, so you know what it describes, and you know it's a String.
- Primitives follow it too, more loosely: `someInteger` is fine.
- Booleans are always `isSomeBoolean`, named on the positive side so they are usually false, or whichever way makes the branching flow smoothest.
- Methods tell you what you get or set: `getSomeDataTypeList`, `setSomeDataTypeList`. Add `From`, `By`, etc. according to the params.
- Params and constructors follow the same rules.

```java
String customerIdString = request.getCustomerIdString();
List<Invoice> unpaidInvoiceList = getUnpaidInvoiceListByCustomerId(customerIdString);
boolean isOverdue = invoice.getDueDate().isBefore(today);
```

Long naming is NOT a problem. Missing data type, logic and sense IS a problem.

## Minimal LOC

Write the minimum lines of code. No fluff.

Changes are minimal LOC too: touch only the lines the change needs.

## Structure

Structure is a must. Wrap logic in well-named methods and classes, and mkdir a directory or package for each concern.

- Public (and any higher visibility) on top, ordered by importance and calling sequence.
- Private at the bottom.
- No spaghetti. Keep it maintainable.

```java
public class InvoiceService {

    /**
     * Returns the unpaid invoices of a customer.
     *
     * @param customerIdString the customer's id
     * @return the unpaid invoices, empty if there are none
     * @throws CustomerNotFoundException if the customer does not exist
     */
    public List<Invoice> getUnpaidInvoiceListByCustomerId(String customerIdString) {
        Customer customer = getCustomerById(customerIdString);
        return getUnpaidInvoiceListFrom(customer.getInvoiceList());
    }

    private Customer getCustomerById(String customerIdString) {
        return customerRepository.findById(customerIdString)
                .orElseThrow(() -> new CustomerNotFoundException(customerIdString));
    }

    private List<Invoice> getUnpaidInvoiceListFrom(List<Invoice> invoiceList) {
        return invoiceList.stream().filter(invoice -> !invoice.isPaid()).toList();
    }
}
```

Build boring and descriptive code.

## Docs

No documentation except the minimal industry standard: above each public method, a description, params, return and throws.

None for private.
