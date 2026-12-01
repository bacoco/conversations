"""Tests for the explicit administrator target and password requirements."""

from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError

import pytest

from demo.management.commands import createsuperuser


@pytest.mark.parametrize(
    ("arguments", "option"),
    [
        (["--password", "test-password"], "--email"),
        (["--email", "admin@example.invalid"], "--password"),
    ],
)
def test_omitted_arguments_do_not_select_or_modify_an_account(arguments, option):
    """An incomplete command must fail before reading or writing an account."""
    with mock.patch.object(createsuperuser, "UserModel") as user_model:
        with pytest.raises(CommandError, match=option):
            call_command(createsuperuser.Command(), *arguments)
        user_model.objects.get.assert_not_called()


def test_explicit_target_is_updated_with_the_supplied_password():
    """The normal command still updates the requested account."""
    with mock.patch.object(createsuperuser, "UserModel") as user_model:
        call_command(
            createsuperuser.Command(),
            "--email",
            "admin@example.invalid",
            "--password",
            "test-password",
        )
        user_model.objects.get.assert_called_once_with(admin_email="admin@example.invalid")
        user = user_model.objects.get.return_value
        user.set_password.assert_called_once_with("test-password")
        user.save.assert_called_once()
