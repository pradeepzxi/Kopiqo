import crypto from 'node:crypto';
import readline from 'node:readline';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${key}`;
}

const cliPassword = process.argv[2];
if (cliPassword) {
  console.log(hashPassword(cliPassword));
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question('Enter new Kopiqo admin password: ', (answer) => {
    rl.close();
    if (!answer || answer.length < 8) {
      console.error('Password must be at least 8 characters.');
      process.exit(1);
    }
    console.log('\nAdd this line to your .env file:');
    console.log(`KOPIQO_ADMIN_PASSWORD_HASH=${hashPassword(answer)}`);
  });
}
