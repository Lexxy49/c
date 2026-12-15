import dotenv from 'dotenv';
dotenv.config();

import { getSupabaseAdmin, listSupabaseAuthUsers } from '../src/supabase.js';
import { initDatabase, SEED_USERS, getUserByEmail, saveUser, getDbStatus } from '../src/db.js';

async function main() {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env');
  }

  const passwordsByRole = {
    Farmer: process.env.SEED_FARMER_PASSWORD,
    'Agricultural Officer': process.env.SEED_OFFICER_PASSWORD,
    Administrator: process.env.SEED_ADMIN_PASSWORD
  };

  if (!passwordsByRole.Farmer || !passwordsByRole['Agricultural Officer'] || !passwordsByRole.Administrator) {
    throw new Error('Provide SEED_FARMER_PASSWORD, SEED_OFFICER_PASSWORD, and SEED_ADMIN_PASSWORD environment variables.');
  }

  await initDatabase();

  const existingAuthUsers = await listSupabaseAuthUsers();
  const existingByEmail = new Map(existingAuthUsers.map(u => [String(u.email || '').toLowerCase(), u]));

  for (const user of SEED_USERS) {
    const emailLower = user.email.toLowerCase();
    const pwd = passwordsByRole[user.role];
    let authUid = existingByEmail.get(emailLower)?.id;

    if (!authUid) {
      const { data, error } = await admin.auth.admin.createUser({
        email: emailLower,
        password: pwd,
        email_confirm: true,
        app_metadata: {
          role: user.role,
          app_user_id: user.id
        },
        user_metadata: {
          name: user.name,
          role: user.role,
          app_user_id: user.id,
          county: user.county,
          farm_name: user.farmName || '',
          phone: user.phone || ''
        }
      });
      if (error) {
        throw new Error(`Failed creating Supabase Auth user ${emailLower}: ${error.message}`);
      }
      authUid = data.user.id;
      console.log(`Created Supabase Auth user: ${emailLower} (${user.role})`);
    } else {
      const { error } = await admin.auth.admin.updateUserById(authUid, {
        password: pwd,
        email_confirm: true,
        app_metadata: {
          role: user.role,
          app_user_id: user.id
        },
        user_metadata: {
          name: user.name,
          role: user.role,
          app_user_id: user.id,
          county: user.county,
          farm_name: user.farmName || '',
          phone: user.phone || ''
        }
      });
      if (error) {
        throw new Error(`Failed updating Supabase Auth user ${emailLower}: ${error.message}`);
      }
      console.log(`Updated Supabase Auth user: ${emailLower} (${user.role})`);
    }

    const dbUser = await getUserByEmail(emailLower);
    await saveUser({ ...(dbUser || user), authUid });
  }

  const status = await getDbStatus();
  console.log('Supabase status after seed:', JSON.stringify(status));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
