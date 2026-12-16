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
