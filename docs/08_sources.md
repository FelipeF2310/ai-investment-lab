# Source notes

This foundation applies the research reviewed earlier in the Humana AI Investment Lab course-review report. It does not reproduce those experiments. The sources below support the business rationale and selected implementation principles; our product choices, fixtures and demonstration criteria remain proposals.

## Public Humana rationale

1. **Humana Q3 2025 earnings call, November 5, 2025, PDF page 4.** CEO Jim Rechtin discussed Agent Assist's call accuracy and response-time benefits and forecast savings from AI and Genpact finance outsourcing together. Do not present the forecast as realized AI-only ROI. [Humana-hosted transcript](https://humana.gcs-web.com/static-files/e8288a1b-d386-4a86-ac9f-42f7be9153eb).
2. **IBM Humana Apptio case study, page copyright October 2026.** Kevin Brown, Strategic Advancement Principal, TBM / Cost Transparency, states: “We didn’t have the ability to bridge the gap between tech cost and value realization.” The case describes cost visibility and a developing value-measurement discipline. It does not prove that our exact proposed workflow is absent internally. [Case study](https://www.ibm.com/case-studies/humana-apptio).

## Research translated into product choices

| Source | Limited application here |
| --- | --- |
| [Sutton, Berkeley coding-agent slides, pp. 22–29](https://rdi.berkeley.edu/adv-llm-agents/slides/Code%20Agents%20and%20AI%20for%20Vulnerability%20Detection.pdf) | Consider procedural control for a defined workflow; keep model interpretation bounded |
| [OpenScholar](https://arxiv.org/abs/2411.14199) | Source-linked synthesis and targeted revision; independently check factual support and coverage |
| [DeepScholar-Bench](https://arxiv.org/abs/2508.20033) | Separate retrieval, synthesis and verifiability rather than reward polished writing alone |
| [Large Language Monkeys](https://arxiv.org/abs/2407.21787) | Distinguish correct-candidate availability from reliable final selection |
| [RLEF](https://arxiv.org/abs/2410.02089) | Precise feedback and separate acceptance evidence; no RL training is proposed |
| [Autoformalization with LLMs](https://arxiv.org/abs/2205.12615) | Correctly checking an encoded claim does not establish that its meaning matches the intended question |
| [GDPval](https://arxiv.org/abs/2510.04374) | Evaluate complete work products and account for review/fallback effort; task capability is not enterprise ROI |
| [Progent](https://arxiv.org/html/2504.11703v1) | Enforce declared tool boundaries; allowed actions do not guarantee truthful output |
| [AgentPoison](https://arxiv.org/abs/2407.12784) | Preserve provenance and approval status for reusable evidence/examples |

The exhaustive reading review is a separate companion, not copied into this build package. Most underlying experiments concern coding, mathematics, retrieval or controlled environments. Their transfer to this product remains a hypothesis to test.

## Design guidance

- [GOV.UK Service Manual: Making prototypes](https://www.gov.uk/service-manual/design/making-prototypes): build realistic interactions to learn before production commitment.
- [IBM Carbon: Data table guidance](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines): readable structured comparisons and appropriate access to detail.
- [W3C WAI: Modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): modal focus and keyboard expectations.

The proposed three-stage workflow and visual tokens are tailored choices, not a universal industry standard or a claimed Humana design system.

## Implementation documentation

- [Next.js installation](https://nextjs.org/docs/app/getting-started/installation) and [Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers): the suggested web/server scaffold for the next build. The foundation itself is framework-independent.
- [Node.js test runner](https://nodejs.org/api/test.html): native tests used for the reusable domain logic. Tests were run on Node 24.22.3.

The brief follows the ChatPRD Product Brief for AI Development template. That template supplies structure; the requirements and decisions are specific to this project.
