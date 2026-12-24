# Arborescence du site Brunette Paris

Source unique des adresses et des menus : `src/lib/routes.ts`. Les libellés se modifient dans
Keystatic › Réglages globaux › Navigation / Pied de page.

## Plan du site

Depuis décembre 2026, le site est segmenté par public : **Professionnels** et **Particuliers**.
Les pages Journal, Réalisations et Kit d'échantillons ont été retirées.
L'accueil et le menu s'adressent d'abord aux entreprises ; la seule 3D du site est le simulateur `/entreprises/studio-cadeaux`.

```
/                                   Accueil pro (offres, simulateur de logo, occasions ; bandeau particuliers en bas de page)
│
├── PROFESSIONNELS ▾
│   ├── /entreprises                    Page d'accueil pro (arguments, offres, méthode, FAQ pro)
│   ├── /entreprises/<offre>            Offres (Événements, Sur-mesure marques, Hôtellerie-golf)
│   ├── /entreprises/studio-cadeaux     Simulateur de logo sur cuir, en 3D (aussi en accès direct dans le menu)
│   └── /entreprises/cadeaux/<occasion> Idées par occasion (hors menu, liées depuis l'accueil et le studio)
│
├── PARTICULIERS ▾
│   ├── /creations                      Galerie filtrable
│   ├── /creations/<pièce>              Fiche pièce (lien ajouté vers /entretien)
│   ├── /sur-mesure                     NOUVEAU · commande sur mesure particulier (projets, étapes, repères prix/délais, FAQ)
│   └── /entretien                      NOUVEAU · conseils par cuir, bons gestes, réparation, FAQ
│
├── L'ATELIER ▾
│   ├── /atelier                        Histoire, matières, finitions, galerie
│   ├── /collaborations                 NOUVEAU · collaborations avec d’autres artisans (Keystatic › Collaborations)
│   ├── /collaborations/<slug>          NOUVEAU · fiche collaboration (deux savoir-faire, chapitres, pièces, galerie). 1re : Metal Nature
│   └── /faq                            NOUVEAU · FAQ générale par thèmes, sommaire d'ancres
│
├── /contact                            Formulaire. Préremplissage : ?profil=entreprise|particulier, ?piece=…, ?objet=reparation
│
└── Pied de page légal
    ├── /mentions-legales
    ├── /confidentialite                NOUVEAU (RGPD, formulaire)
    └── /conditions-generales-de-vente  NOUVEAU (prérequis à la vente Stripe)
```

## Parcours

- **Acheteur pro** : Accueil › offre ou simulateur de logo › devis (`/contact?profil=entreprise`).
- **Particulier** : Accueil › Particuliers › Créations › fiche pièce › « Demander cette pièce » ; ou Créations › Sur-mesure › devis (`?profil=particulier`).
- **Après achat** : fiche pièce › Entretien › réparation.
- **Référencement** : la FAQ et la page Entretien captent les recherches longues (« entretenir sac cuir », « sac cuir sur mesure Paris »…).

## Données structurées ajoutées

`FAQPage` (Entreprises, Sur-mesure, Entretien, FAQ), `BreadcrumbList` (toutes les nouvelles pages),
`Service` (Sur-mesure). Le `LocalBusiness` global reste dans `Base.astro`.

## Contenus à fournir par la cliente

Tout est éditable dans Keystatic ; chaque photo manquante affiche un cadre décrivant la photo attendue.
Rechercher `TODO` dans `content/` pour la liste des textes à valider (FAQ, délais, prix, CGV, confidentialité).

- Lettre d'information : renseigner le lien dans Réglages › Pied de page › Lettre d'information pour afficher le bloc.
