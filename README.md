# Garmin Analytics MVP v0.1

MVP demonstrativ, responsive, în limba română. Deschide `index.html` în browser sau publică folderul pe un hosting static (de exemplu Netlify/Vercel).

## Ce funcționează acum
- Dashboard dark mode, responsive pentru mobil și desktop.
- Date demonstrative pentru alergare, ciclism, drumeții, înot și sală/fitness.
- KPI-uri calculate din activitățile afișate.
- Filtrare după sport și căutare în activități.
- Modal cu pașii de conectare Garmin.

## Ce NU este încă activ
Nu există încă autentificare reală, stocare persistentă, sincronizare Garmin sau OAuth. Datele din interfață sunt fictive. Nu introduce parola Garmin. Conectarea reală necesită accesul aprobat de Garmin și implementarea callback-urilor pe server.

## Baza de date
`supabase/schema.sql` definește tabelele de profil, activități, metrici și conexiuni Garmin, cu Row Level Security. Politicile permit acces numai la rândurile cu `user_id = auth.uid()`. Rolul de administrator nu ocolește izolarea datelor.

## Publicare rapidă
1. Încarcă folderul într-un repository privat GitHub.
2. Importă repository-ul în Vercel sau Netlify.
3. Pentru această versiune statică nu sunt necesare variabile de mediu.
4. Pentru următoarea etapă, creează un proiect Supabase și rulează `supabase/schema.sql` în SQL Editor.

## Următoarele etape
1. Supabase Auth: înregistrare, autentificare, resetare parolă și invitații.
2. Dashboard alimentat din PostgreSQL, cu RLS testat pentru doi utilizatori.
3. Garmin Personal API pentru contul proprietarului aplicației.
4. Garmin Business API pentru utilizatorii externi, după aprobarea Garmin.
5. Sincronizare securizată, criptarea tokenurilor și audit.

Personal API este doar pentru datele contului personal; Business API și permisiunile sale depind de aprobarea și pachetul Garmin. Nici administratorul nu va vedea datele private ale altor utilizatori.
