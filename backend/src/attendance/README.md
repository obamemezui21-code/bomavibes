# Portail de présence scolaire

Module autonome accessible sur `/ecole`. Il ne réutilise ni les rôles ni les
comptes de BomaVibes (qui restent réservés aux adultes). Firestore est utilisé
via l’Admin SDK; aucune règle client n’ouvre les collections
`schoolAttendance*`.

## Mise en route

Ajouter ces variables au fichier d’environnement du backend :

```env
SCHOOL_ATTENDANCE_SETUP_KEY=<clé d’installation longue et unique>
SCHOOL_ATTENDANCE_TOKEN_SECRET=<secret aléatoire d’au moins 32 caractères>
SCHOOL_ATTENDANCE_FACE_KEY=<clé hexadécimale de 64 caractères>
```

Générer chaque secret séparément, sans le publier ni le committer :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`SCHOOL_ATTENDANCE_SETUP_KEY` sert une seule fois à créer le premier
établissement et son responsable sur `/ecole`. Les identifiants enseignants et
élèves sont propres au portail. L’enseignant crée les classes, puis les
comptes élèves; un code d’activation à usage unique et valable sept jours est
remis à chaque élève. Les élèves choisissent leur mot de passe lors de
l’activation.

L’installation du backend télécharge les modèles locaux de reconnaissance
faciale dans `backend/models/` et vérifie leur SHA-256 :

- YuNet, détection et cinq points d’alignement, licence MIT :
  [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet).
- SFace, gabarits de reconnaissance, licence Apache-2.0 :
  [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface).

La reconnaissance reste désactivée sans les deux modèles, le secret de session
et la clé de chiffrement. Le pointage QR et manuel continuent de fonctionner.

## Appel

- L’enseignant démarre une séance; tous les élèves inscrits commencent avec le
  statut « absent ».
- Le QR de séance contient un jeton signé valable 45 secondes. L’élève le
  scanne avec la caméra de son téléphone, se connecte à son compte scolaire et
  est marqué présent uniquement s’il appartient à la classe de la séance.
- L’enseignant peut corriger chaque statut manuellement et clôturer la séance.
- Pour la reconnaissance, l’enseignant capture un visage à la fois. Le système
  compare le gabarit à ceux des élèves consentants de la classe et ne propose
  qu’un candidat suffisamment distinct; l’enseignant doit confirmer avant
  d’enregistrer la présence. En cas d’incertitude, il faut utiliser le QR ou
  le pointage manuel.

## Données biométriques et limites

- La participation faciale est facultative; un élève peut toujours utiliser le
  QR ou être marqué manuellement.
- L’établissement doit vérifier l’autorisation du parent ou représentant
  légal avant de permettre l’inscription faciale. L’enseignant enregistre
  cette vérification dans le portail; l’élève confirme ensuite l’accord pour
  son inscription.
- Les photos sont traitées en mémoire et ne sont pas enregistrées. Seul le
  vecteur facial est conservé dans Firestore, chiffré avec AES-256-GCM.
  `SCHOOL_ATTENDANCE_FACE_KEY` doit être sauvegardée de manière sécurisée :
  sa perte rend les gabarits illisibles.
- L’élève peut supprimer son gabarit et l’enseignant peut retirer l’autorisation.
- La capture est supervisée et limitée à un visage. Le système ne fait pas de
  détection de vivacité; une photo présentée à la caméra peut tromper un
  contrôle. La reconnaissance n’est donc jamais une preuve suffisante et
  l’enseignant confirme chaque proposition.
- Le seuil SFace est volontairement conservateur mais doit être évalué avec
  les appareils et conditions de l’établissement avant un usage réel. Ne pas
  utiliser le résultat facial seul pour sanctionner un élève.

Les comptes, listes, séances et historiques sont propres à cette installation
du portail. Il n’y a actuellement qu’un établissement initialisé par instance
backend.
