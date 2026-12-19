-- Fuller research-use-only descriptions (Dec 18). No dosing, no health claims.
create temp table _d(name text, body text) on commit drop;
insert into _d values
('PP-3-RT', $$PP-3-RT, also known as retatrutide, is a synthetic peptide of 39 amino acids with a fatty diacid side chain that helps it bind albumin. It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

In published laboratory research, retatrutide is studied as a triple agonist: a single molecule that activates the GIP, GLP-1 and glucagon receptors. Researchers use it to compare single, dual and triple receptor activation and to study how these signaling pathways interact.$$),
('PP-BPC-157', $$PP-BPC-157, also known as Body Protection Compound 157, is a synthetic pentadecapeptide (15 amino acids) with the sequence Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val. Its sequence is derived from a protein found in gastric juice. It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

BPC-157 is one of the most widely studied research peptides in preclinical literature. Laboratory and animal studies have looked at it in models of tissue repair, blood-vessel formation (angiogenesis) and nitric oxide signaling. It is valued in research for its stability in solution compared with many other peptides.$$),
('PP-GLW', $$PP-GLW is a research blend of three peptides in one vial, supplied as a lyophilized (freeze-dried) powder:

* GHK-Cu — a naturally occurring copper-binding tripeptide (Gly-His-Lys) complexed with copper
* BPC-157 — a synthetic pentadecapeptide (15 amino acids)
* TB-500 — a synthetic peptide fragment based on the active region of thymosin beta-4

Each of these peptides is studied separately in published preclinical research on skin, connective tissue and repair models. The blend lets researchers work with all three from a single vial.$$),
('PP-MLTN-I', $$PP-MLTN-I, also known as Melanotan I or afamelanotide, is a synthetic analog of alpha-melanocyte-stimulating hormone (α-MSH), a 13-amino-acid peptide. Two substitutions make it more stable than the natural hormone. It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

In laboratory research, it is studied as an agonist of the melanocortin 1 receptor (MC1R), the receptor that controls melanin production in pigment cells. Researchers use it to study melanocortin signaling and pigmentation pathways.$$),
('PP-NAD+', $$PP-NAD+ is nicotinamide adenine dinucleotide, a coenzyme found in every living cell. It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

NAD+ carries electrons in the reactions cells use to make energy, and it is used up by enzymes such as sirtuins and PARPs. Because cellular NAD+ levels decline with age in many models, it is an active area of research in metabolism, mitochondrial function and cellular aging.$$),
('PP-SS-31', $$PP-SS-31, also known as elamipretide or MTP-131, is a synthetic tetrapeptide (D-Arg-Dmt-Lys-Phe-NH2). It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

In laboratory research, SS-31 is studied because it concentrates in the inner membrane of mitochondria, where it binds cardiolipin, a lipid that holds the energy-producing machinery together. Researchers use it to study mitochondrial function and oxidative stress.

This research-product listing is not intended to represent or substitute for FDA-approved FORZINITY (elamipretide) or any other approved prescription product.$$),
('PP-TESA', $$PP-TESA, also known as tesamorelin, is a synthetic analog of growth hormone-releasing hormone (GHRH). It is the full 44-amino-acid GHRH sequence with a trans-3-hexenoyl group added to the first amino acid, which makes it more resistant to breakdown. It is supplied as a lyophilized (freeze-dried) powder in a sealed vial.

In laboratory research, tesamorelin is studied for how it activates the GHRH receptor in the pituitary and how that affects the body's own growth-hormone release.

This research-product listing is not intended to represent or substitute for FDA-approved EGRIFTA WR, EGRIFTA SV, or any other prescription tesamorelin product.$$);

update product_catalog p set research_summary =
  p.display_name || E'\n\n' || d.body || E'\n\n' ||
  'Every batch is third-party tested for identity and purity. Open the lab report on this page to see the results for the batch.' || E'\n\n' ||
  'For laboratory research use only. Not for human or veterinary use.' || E'\n\n' ||
  p.display_name || ' is an experimental research compound and is not presented as an approved drug, dietary supplement or therapeutic treatment. The information provided is intended solely for research and educational purposes and should not be interpreted as a recommendation for human use or as evidence that it can diagnose, treat, cure or prevent any disease or medical condition.' || E'\n\n' ||
  'Researchers should consult applicable institutional requirements, laboratory protocols, applicable regulations and current scientific literature before use. Store sealed vials refrigerated and away from light, as directed on the label.',
  updated_at = now()
from _d d where p.display_name = d.name;

-- Strengths with no description get their sibling's description.
update product_catalog p set research_summary = s.research_summary, updated_at = now()
from (select distinct on (display_name) display_name, research_summary from product_catalog
      where research_summary ~* ' (is|are) (a|an) ' order by display_name, length(research_summary) desc) s
where p.display_name = s.display_name and p.display_name in ('PP-EPTLN','PP-SMX')
  and (p.research_summary is null or p.research_summary !~* ' (is|are) (a|an) ');
-- Dec 19: ppu_best_sellers(p_limit) added (migration ppu_best_sellers); ship-label v10 adds action probe.
