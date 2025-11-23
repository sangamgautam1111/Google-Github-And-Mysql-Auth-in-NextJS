import NextAuth from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import GitHubProvider from 'next-auth/providers/github';
import CredentialsProvider from 'next-auth/providers/credentials';
import pool from '@/lib/db';
import { verifyPassword } from '@/lib/auth';

export const authOptions = {
  providers: [
    // Google Provider
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
    
    // GitHub Provider
    GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    }),
    
    // Credentials Provider (Email/Password)
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Please enter email and password');
        }

        try {
          const [users] = await pool.query(
            'SELECT * FROM users WHERE email = ? AND provider = ?',
            [credentials.email, 'credentials']
          );

          if (users.length === 0) {
            throw new Error('No user found with this email');
          }

          const user = users[0];
          const isValid = await verifyPassword(credentials.password, user.password);

          if (!isValid) {
            throw new Error('Invalid password');
          }

          return {
            id: user.id.toString(),
            email: user.email,
            name: user.name,
            image: user.image
          };
        } catch (error) {
          console.error('Auth error:', error);
          throw new Error(error.message || 'Authentication failed');
        }
      }
    })
  ],

  callbacks: {
    async signIn({ user, account, profile }) {
      if (account.provider === 'google' || account.provider === 'github') {
        try {
          // Check if user exists
          const [existingUsers] = await pool.query(
            'SELECT * FROM users WHERE email = ?',
            [user.email]
          );

          if (existingUsers.length > 0) {
            // User exists - update their info
            await pool.query(
              'UPDATE users SET name = ?, image = ?, provider = ?, provider_id = ? WHERE email = ?',
              [user.name, user.image, account.provider, account.providerAccountId, user.email]
            );
          } else {
            // Create new user
            await pool.query(
              'INSERT INTO users (email, name, image, provider, provider_id) VALUES (?, ?, ?, ?, ?)',
              [user.email, user.name, user.image, account.provider, account.providerAccountId]
            );
          }

          return true;
        } catch (error) {
          console.error('Sign in error:', error);
          return false;
        }
      }

      return true;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub;
      }
      return session;
    },

    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    }
  },

  pages: {
    signIn: '/login',
    error: '/login',
  },

  session: {
    strategy: 'jwt',
    maxAge: 7 * 24 * 60 * 60, // 7 days
  },

  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };