---
title: The Torah as a graph
description: Query and explore the Torah as an RDF graph with SPARQL.
url: https://theboringcode.dev/graph
---

# The Torah as a graph

The Torah is an RDF graph. Explore it at https://theboringcode.dev/graph, or query it with SPARQL 1.1 at https://theboringcode.dev/sparql (GET `?query=` or POST; SELECT and ASK return `application/sparql-results+json`, CONSTRUCT and DESCRIBE return `text/turtle`).

- Data: [torah.ttl](https://theboringcode.dev/ontology/torah.ttl)
- Decisions: [decisions.ttl](https://theboringcode.dev/ontology/decisions.ttl), the trees behind reviews and answers; walk them with the MCP tool `walk_the_graph`
- Vocabulary: [ontology.ttl](https://theboringcode.dev/ontology/ontology.ttl)
- Shapes (SHACL): [shapes.ttl](https://theboringcode.dev/ontology/shapes.ttl)

The whole Torah, every principle and every block in reading order (`?text` for statements and rules, `?code` for examples):

```sparql
PREFIX t: <https://theboringcode.dev/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?principle ?type ?label ?text ?language ?code WHERE {
  ?p a t:Principle ; t:title ?principle ; t:order ?principleOrder .
  ?block t:partOf ?p ; a ?type ; rdfs:label ?label ; t:order ?blockOrder .
  OPTIONAL { ?block t:text ?text } OPTIONAL { ?block t:language ?language ; t:code ?code }
} ORDER BY ?principleOrder ?blockOrder
```

Every rule of one principle:

```sparql
PREFIX t: <https://theboringcode.dev/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?label ?text WHERE { ?rule a t:Rule ; t:partOf t:naming ; rdfs:label ?label ; t:text ?text ; t:order ?order } ORDER BY ?order
```

Every branch of the naming decisions, and where it leads:

```sparql
PREFIX t: <https://theboringcode.dev/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?question ?key ?next WHERE {
  t:naming_tree t:startsAt/(^t:fromDecision/t:next)* ?decision . ?decision a t:Decision ; t:question ?question .
  ?answer t:fromDecision ?decision ; t:key ?key ; t:next ?next ; t:order ?order
} ORDER BY ?decision ?order
```
