const CONTENT_VERSION = "2026-12-25.1";
const SOURCE_REFERENCE =
    "Document pédagogique de référence sur la fiscalité et la paie au Gabon, transmis par le porteur du projet (référence bibliographique détaillée non fournie).";

function option(id, text) {
    return { id, text };
}

function question(id, level, type, prompt, options, correctOptionIds, explanation) {
    return {
        id,
        level,
        type,
        prompt,
        options,
        correctOptionIds,
        explanation,
        sourceReference: SOURCE_REFERENCE,
        contentVersion: CONTENT_VERSION,
    };
}

const FISCAL_CHALLENGE_QUESTIONS = [
    question("beginner-01", "beginner", "single", "Que représente le salaire brut ?", [
        option("a", "Le salaire avant les retenues."),
        option("b", "Le salaire après toutes les retenues."),
        option("c", "Le montant versé uniquement par l’employeur."),
        option("d", "Le salaire net augmenté des primes."),
    ], ["a"], "Le salaire brut est présenté avant la déduction des retenues salariales."),
    question("beginner-02", "beginner", "single", "Quel est le taux CNSS salarial utilisé dans le document ?", [
        option("a", "2 %."),
        option("b", "5 %."),
        option("c", "9 %."),
        option("d", "10 %."),
    ], ["b"], "Le document pédagogique fourni utilise un taux CNSS salarial de 5 %."),
    question("beginner-03", "beginner", "calculation", "Quelle retenue CNAMGS obtient-on sur 574 200 FCFA à 2 % ?", [
        option("a", "5 742 FCFA."),
        option("b", "11 484 FCFA."),
        option("c", "28 710 FCFA."),
        option("d", "114 840 FCFA."),
    ], ["b"], "Calcul : 574 200 × 0,02 = 11 484 FCFA."),
    question("beginner-04", "beginner", "single", "La part patronale est-elle retirée du salaire net ?", [
        option("a", "Oui, toujours."),
        option("b", "Non."),
        option("c", "Oui, uniquement pour les salariés mariés."),
        option("d", "Seulement lorsque le salaire est payé en espèces."),
    ], ["b"], "La part patronale correspond à une charge de l’employeur, et non à une retenue sur le salaire net du salarié."),
    question("beginner-05", "beginner", "single", "Sur quelle partie du revenu calcule-t-on la TCS ?", [
        option("a", "Sur la partie dépassant 150 000 FCFA."),
        option("b", "Sur la totalité du revenu, dès le premier franc."),
        option("c", "Uniquement sur les 150 000 premiers FCFA."),
        option("d", "Sur la part patronale uniquement."),
    ], ["a"], "Dans le document pédagogique étudié, la franchise est de 150 000 FCFA : le calcul porte sur la partie qui la dépasse."),
    question("beginner-06", "beginner", "multiple", "Quelles sont les fonctions de la CNSS ?", [
        option("a", "Les retraites."),
        option("b", "Les allocations familiales."),
        option("c", "Les accidents du travail."),
        option("d", "La fixation des salaires du secteur privé."),
    ], ["a", "b", "c"], "Les trois fonctions citées dans le document sont les retraites, les allocations familiales et les accidents du travail."),
    question("beginner-07", "beginner", "single", "À quoi sert l’abattement fiscal de 20 % ?", [
        option("a", "À réduire la base imposable."),
        option("b", "À augmenter le salaire brut."),
        option("c", "À calculer les jours de congé."),
        option("d", "À remplacer les cotisations patronales."),
    ], ["a"], "Un abattement de 20 % diminue la base utilisée pour le calcul de l’impôt, selon l’exercice pédagogique."),
    question("beginner-08", "beginner", "single", "Selon le document, l’indemnité de licenciement est-elle taxée ?", [
        option("a", "Oui, dans tous les cas."),
        option("b", "Non."),
        option("c", "Seulement si le salarié a des enfants."),
        option("d", "Elle est toujours traitée comme un salaire ordinaire."),
    ], ["b"], "La réponse suit le document de référence fourni pour ce jeu ; elle ne certifie pas le traitement fiscal actuellement applicable."),
    question("beginner-09", "beginner", "single", "Combien de parts possède un salarié marié sans enfant ?", [
        option("a", "1 part."),
        option("b", "2 parts."),
        option("c", "2,5 parts."),
        option("d", "3 parts."),
    ], ["b"], "Le document pédagogique attribue 2 parts à la situation décrite."),
    question("beginner-10", "beginner", "single", "À quoi sert le journal de calcul ?", [
        option("a", "À enregistrer les calculs et leurs justifications."),
        option("b", "À remplacer les pièces justificatives du salarié."),
        option("c", "À déterminer seul les taux applicables."),
        option("d", "À enregistrer uniquement les paiements en espèces."),
    ], ["a"], "Le journal conserve la trace des calculs ainsi que les justifications permettant de les vérifier."),
    question("intermediate-01", "intermediate", "calculation", "Quelle est la TCS sur un revenu de 300 000 FCFA, avec une franchise de 150 000 FCFA et un taux de 5 % ?", [
        option("a", "7 500 FCFA."),
        option("b", "15 000 FCFA."),
        option("c", "17 500 FCFA."),
        option("d", "150 000 FCFA."),
    ], ["a"], "Base de calcul : 300 000 − 150 000 = 150 000 FCFA. TCS : 150 000 × 5 % = 7 500 FCFA."),
    question("intermediate-02", "intermediate", "multiple", "Quelles informations permettent d’identifier correctement un salarié ?", [
        option("a", "Le numéro CNSS."),
        option("b", "La situation matrimoniale."),
        option("c", "La date d’embauche."),
        option("d", "La couleur préférée."),
        option("e", "Le montant de ses achats personnels."),
    ], ["a", "b", "c"], "Les informations retenues par le document sont le numéro CNSS, la situation matrimoniale et la date d’embauche."),
    question("intermediate-03", "intermediate", "true_false", "Les allocations familiales sont-elles associées à la CNSS ?", [
        option("true", "Vrai."),
        option("false", "Faux."),
    ], ["true"], "Le document pédagogique associe les allocations familiales aux fonctions de la CNSS."),
    question("intermediate-04", "intermediate", "calculation", "Quel est le montant de la CNSS sur une base de 400 000 FCFA à 5 % ?", [
        option("a", "2 000 FCFA."),
        option("b", "5 000 FCFA."),
        option("c", "20 000 FCFA."),
        option("d", "80 000 FCFA."),
    ], ["c"], "Calcul : 400 000 × 0,05 = 20 000 FCFA."),
    question("intermediate-05", "intermediate", "single", "Quel est le rôle principal de la CNAMGS ?", [
        option("a", "Assurer la couverture maladie et l’accès aux soins."),
        option("b", "Gérer les allocations de retraite."),
        option("c", "Fixer les salaires de chaque entreprise."),
        option("d", "Tenir le journal de calcul de la paie."),
    ], ["a"], "La fonction indiquée dans la question et le document est la couverture maladie et l’accès aux soins."),
    question("intermediate-06", "intermediate", "true_false", "L’indemnité de licenciement et le salaire ordinaire ont-ils nécessairement le même traitement fiscal ?", [
        option("true", "Vrai."),
        option("false", "Faux."),
    ], ["false"], "Ils n’ont pas nécessairement le même traitement selon le document pédagogique. Vérifier la règle applicable avant tout usage réel."),
    question("intermediate-07", "intermediate", "calculation", "Quelle est la base imposable après un abattement de 20 % sur 500 000 FCFA ?", [
        option("a", "100 000 FCFA."),
        option("b", "400 000 FCFA."),
        option("c", "480 000 FCFA."),
        option("d", "500 000 FCFA."),
    ], ["b"], "Abattement : 500 000 × 20 % = 100 000 FCFA. Base après abattement : 500 000 − 100 000 = 400 000 FCFA."),
    question("intermediate-08", "intermediate", "single", "Pourquoi distinguer les parts salariale et patronale ?", [
        option("a", "Pour différencier les retenues du salarié des charges de l’employeur."),
        option("b", "Pour additionner toutes les charges au salaire net."),
        option("c", "Pour éviter d’indiquer les retenues sur le bulletin."),
        option("d", "Pour remplacer la base imposable par le salaire brut."),
    ], ["a"], "Cette distinction permet de ne pas confondre ce qui est retenu au salarié avec les charges dues par l’employeur."),
    question("intermediate-09", "intermediate", "single", "Quelle fonction permet de vérifier les calculs de l’IRPP ?", [
        option("a", "Le journal de calcul."),
        option("b", "Le registre des congés."),
        option("c", "Le planning des équipes."),
        option("d", "Le relevé des présences uniquement."),
    ], ["a"], "Le journal de calcul conserve les calculs et leurs justifications, ce qui facilite leur vérification."),
    question("intermediate-10", "intermediate", "multiple", "Quels éléments faut-il vérifier pour garantir la fiabilité d’un moteur de paie ?", [
        option("a", "Les taux."),
        option("b", "Les assiettes."),
        option("c", "Les plafonds."),
        option("d", "Les dates d’effet."),
        option("e", "La couleur de l’interface."),
    ], ["a", "b", "c", "d"], "La fiabilité suppose de vérifier les taux, les assiettes, les plafonds et les dates d’effet utilisés par le moteur."),
];

module.exports = { CONTENT_VERSION, SOURCE_REFERENCE, FISCAL_CHALLENGE_QUESTIONS };
