"""
Promote (or create) a user as an R&D admin.

Admins can access the R&D infrastructure area (training documents + rule
proposals). Run from the project root with the venv:

    venv/bin/python scripts/make_admin.py alice@example.com
    venv/bin/python scripts/make_admin.py new@example.com --password secret123 --create

Without --create the user must already exist.
"""
import argparse
import sys

from app.db import User, get_session, init_db


def main() -> int:
    parser = argparse.ArgumentParser(description="Promote or create an R&D admin user.")
    parser.add_argument("email")
    parser.add_argument("--password", help="Password (required with --create)")
    parser.add_argument("--full-name", default=None)
    parser.add_argument("--create", action="store_true", help="Create the user if missing")
    args = parser.parse_args()

    init_db()
    email = args.email.strip().lower()
    session = get_session()
    try:
        user = session.query(User).filter(User.email == email).first()
        if user is None:
            if not args.create:
                print(f"No user with email {email}. Use --create --password ... to make one.")
                return 1
            if not args.password:
                print("--password is required with --create.")
                return 1
            from app.auth import hash_password

            user = User(
                email=email,
                password_hash=hash_password(args.password),
                full_name=args.full_name,
                is_admin=1,
            )
            session.add(user)
            session.commit()
            print(f"Created admin user {email} (id={user.id}).")
            return 0

        user.is_admin = 1
        session.commit()
        print(f"User {email} (id={user.id}) is now an admin.")
        return 0
    finally:
        session.close()


if __name__ == "__main__":
    sys.exit(main())
