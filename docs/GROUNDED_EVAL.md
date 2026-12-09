# Grounded answer evaluation

The synthetic Velora and Aquilaris fixtures exercise retrieval and citation validation without a model installation. Run the focused suite with Node 24 and pnpm 11.25.0.

```sh
pnpm exec vitest run tests/grounded-eval.test.ts tests/grounded-provider.test.ts
```

| Case | What the suite checks |
|---|---|
| Supported EN, DE and VI questions | The production retriever ranks the expected original page above competing material. The answer path forwards the requested language and returns the original quotation and page. |
| Unsupported fact and wrong module | A provider's unsupported response becomes an empty answer. Selecting a module with no matching evidence prevents a provider call even when another module contains the answer. |
| Instructions embedded in source text | Instructions stay inside the serialized evidence payload. The response and citations come from the deterministic mock and the production formatter. |
| Incorrect page, marker or quotation | Provider metadata cannot override the original page. Incorrect marker IDs and quotations that do not match the cited text cause validation to fail. |
| Provider unavailable or timed out | Both simulated failures reach the caller. The local adapter checks its cloud-disabled status, passes an abort signal and limits the response to 128 KiB before parsing. Streaming fixtures cover split UTF-8, incomplete or duplicate terminal frames and client disconnects. |

The evaluation runs the lexical retriever and answer validator with a deterministic provider. The transport tests use synthetic Ollama responses. It measures deterministic ranking, request shape and evidence handling. Answer accuracy, model resistance to instructions and actual timeout duration require separate provider measurements. The module cases feed an explicitly selected fixture subset. The Hono integration suite covers authenticated account isolation. [Evaluation tests](../tests/grounded-eval.test.ts), [synthetic corpus](../tests/fixtures/grounded-eval.ts), [API integration tests](../tests/api.test.ts).


### Reproducible summary report (M34)

Run `node --import tsx scripts/evaluate-grounding.ts` from the repository root. The command prints a stable JSON summary and returns nonzero on failures. The fixed synthetic corpus measures lexical recall@1, exact material/page/quotation citations, unsupported-question abstention and refusal to call the provider for wrong-module evidence. It does not evaluate live model accuracy, persistent hybrid retrieval or API authorization.
