using dosier_application.Security.DTOs;

namespace dosier_application.Security;

public interface IAuthService
{
    Task<(AuthResponse? Auth, LoginBlockedResponse? Blocked)> LoginAsync(LoginRequest request);
    string GenerateToken(AuthResponse user);
    string GenerateRefreshToken(string username);
    Task<dosier_domain.Identity.Entities.User?> GetOrProvisionUserByCedulaAsync(string cedula);
    Task<dosier_domain.Identity.Entities.User> ProvisionUserAsync(string username, string name, string password, string table, string sigafiId);
    Task<AuthResponse?> RefreshAuthResponseAsync(string username);
    Task<AuthResponse?> GetAuthResponseForUserByIdAsync(int idUsuario);
    Task<AuthResponse?> LoginWithMicrosoftAsync(MicrosoftLoginRequest request);

    /// <summary>
    /// Obtiene el ID interno del usuario y su estado de aceptación LOPDP para la sesión activa.
    /// </summary>
    Task<(int? IdUsuario, bool AceptoLopdp)> GetUserStatusAsync(string idReferencia);
}
