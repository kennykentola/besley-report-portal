# BESLEY SCHOOL Report Portal

Online report sheets: staff upload students and scores (Excel), parents log in and download their own child's report as PDF.
Scoring: 1st CA (20) + 2nd CA (10) + Exam (70) = 100.

## Files
- `index.html`, `style.css`, `app.js` - the website
- `config.js` - Supabase URL, public key, school name and address
- `database/` - SQL for Supabase (run in the order of the file numbers: 1, 2, 3, 4, 5, then 6)

## Parent access codes
- A code is created automatically for each student when the student is added/uploaded. Admins view/print them under Students and parents → Parent access codes (pick the class → Show codes → Print). Give each parent only their own child's admission number and code.
- If any student in a class has no code, **Generate missing codes** creates them. **Regenerate** on a row replaces a lost code (the old code stops working immediately).
- Parents create an account, then use **Link your child** with the admission number + access code.

## Managing users (admin)
- Admins see everyone under **Students and parents → Users**: every account (email, name, role, joined/last sign-in dates), including accounts with no role yet. Search and filter by role (admin / teacher / principal / parent / no role yet).
- Set or change a person's role from their dropdown, edit the name shown on reports, or remove a profile (the login itself stays; they just have no role until one is given again). An admin cannot change their own account, and the last admin account cannot be demoted or removed.
- For parents, linked children are listed; **Children** expands the links with an Unlink button per child. Parents can still link themselves with a child's access code.

## Signatures (teacher and principal)
- After staff sign in, the "Your name and signature" box at the top lets each teacher/principal draw, type or upload a signature once and save it on their account. Their full name (saved in the same box) is printed under their signature.
- In **Enter scores**, pick the student/term and use **Signatures on this report**: the class teacher signs with "Sign as teacher" (or "Use my saved signature"), and the principal signs with "Sign as principal". The principal logs in with a `principal` role (an admin sets this under Students and parents → Users). Admins can sign either line.
- A report can only be re-signed by the person who signed it (or an admin, who can also clear a signature). Signed signatures appear on the printed/PDF report parents download; unsigned reports keep a blank line for signing on paper.
- The **Principal's comment** box is editable only by the principal (or an admin) via its "Save principal's comment" button.

## Who can edit what
- Every student record, score (per subject) and report remembers which teacher uploaded/created it.
- Only that teacher — or an admin — can edit it. Editing a student's admission number, name or class happens in the **Student details** box in Enter scores (admins also get an "All students" table in their tab).
- Locked fields are greyed out with a note saying who uploaded them. Excel uploads skip rows owned by another teacher and list them, instead of failing the whole file. Different teachers can still upload different subjects for the same class.
- Records created before the ownership upgrade have no owner yet: the first teacher to save one becomes its owner. Admins can always edit everything.
- Working out class positions can still be done by any teacher/admin for a whole class (it only updates position, number in class and class average).



