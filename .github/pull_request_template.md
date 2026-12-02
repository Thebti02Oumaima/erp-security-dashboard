# Template de Pull Request — ERP Security Dashboard
## 📋 Description
<!-- Décrivez brièvement les changements apportés -->

## 🔗 Lien avec un ticket/issue
Closes #<!-- numéro de l'issue -->

## 🧪 Type de changement
- [ ] 🐛 Correction de bug
- [ ] ✨ Nouvelle fonctionnalité
- [ ] 🔒 Amélioration de sécurité
- [ ] 🔧 Refactoring / amélioration du code
- [ ] 📚 Documentation
- [ ] ⬆️ Mise à jour de dépendance

## ✅ Checklist avant merge
- [ ] `npx tsc --noEmit` passe sans erreur
- [ ] `npm test` passe sans erreur
- [ ] `npm run lint` passe sans warning
- [ ] Aucun secret ou credential hardcodé dans le code
- [ ] La migration Prisma est incluse si le schema a changé
- [ ] Les variables d'environnement ajoutées sont documentées dans `.env.example`
