"""Management user to create a superuser."""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

UserModel = get_user_model()


class Command(BaseCommand):
    """Management command to create a superuser from and email and password."""

    help = "Create a superuser with an email and a password"

    def add_arguments(self, parser):
        """Define required arguments "email" and "password"."""
        parser.add_argument(
            "--email",
            required=True,
            help=("Email for the user."),
        )
        parser.add_argument(
            "--password",
            required=True,
            help="Password for the user.",
        )

    def handle(self, *args, **options):
        """
        Given an email and a password, create a superuser or upgrade the existing
        user to superuser status.
        """
        email = (options.get("email") or "").strip()
        password = options.get("password")
        if not email:
            raise CommandError("--email must name the administrator account.")
        if not password:
            raise CommandError("--password must be provided.")
        try:
            user = UserModel.objects.get(admin_email=email)
        except UserModel.DoesNotExist:
            user = UserModel(admin_email=email)
            message = "Superuser created successfully."
        else:
            if user.is_superuser and user.is_staff:
                message = "Superuser already exists."
            else:
                message = "User already existed and was upgraded to superuser."

        user.is_superuser = True
        user.is_staff = True
        user.set_password(password)
        user.save()

        self.stdout.write(self.style.SUCCESS(message))
