#![no_std]

use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, Env, Symbol};

const PERSISTENT_BUMP_LEDGER_THRESHOLD: u32 = 17_280;
const PERSISTENT_BUMP_LEDGER_EXTEND: u32 = 518_400;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PolicyError {
    PolicyNotFound = 1,
    AgentRevoked = 2,
    ExceedsPerRequestCap = 3,
    ExceedsSessionBudget = 4,
    InvalidAmount = 5,
    Unauthorized = 6,
    PolicyExpired = 7,
    ArithmeticOverflow = 8,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendPolicy {
    pub owner: Address,
    pub agent: Address,
    pub max_per_request: i128,
    pub total_budget: i128,
    pub spent: i128,
    pub tx_count: u32,
    pub expires_at: u64,
    pub revoked: bool,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Policy(Address),
}

#[contract]
pub struct BudgetPolicyContract;

#[contractimpl]
impl BudgetPolicyContract {
    /// Initialize or reset a per-agent spend-cap policy authorized by the owner.
    /// Amounts are denominated in stroops (1 XLM = 10_000_000 stroops).
    pub fn init_policy(
        env: Env,
        owner: Address,
        agent: Address,
        max_per_request: i128,
        total_budget: i128,
        expires_at: u64,
    ) -> Result<SpendPolicy, PolicyError> {
        owner.require_auth();

        if max_per_request <= 0 || total_budget <= 0 || max_per_request > total_budget {
            return Err(PolicyError::InvalidAmount);
        }

        let policy = SpendPolicy {
            owner: owner.clone(),
            agent: agent.clone(),
            max_per_request,
            total_budget,
            spent: 0,
            tx_count: 0,
            expires_at,
            revoked: false,
        };

        let key = DataKey::Policy(agent.clone());
        env.storage().persistent().set(&key, &policy);
        env.storage().persistent().extend_ttl(
            &key,
            PERSISTENT_BUMP_LEDGER_THRESHOLD,
            PERSISTENT_BUMP_LEDGER_EXTEND,
        );

        env.events().publish(
            (Symbol::new(&env, "policy_init"), agent),
            (owner, max_per_request, total_budget, expires_at),
        );

        Ok(policy)
    }

    /// Authorize an x402 payment spend for an autonomous agent.
    /// Enforces revocation status, expiry, per-request cap, and cumulative budget cap.
    /// Returns the remaining budget in stroops upon success.
    pub fn authorize_spend(
        env: Env,
        agent: Address,
        amount: i128,
        endpoint_tag: Symbol,
    ) -> Result<i128, PolicyError> {
        agent.require_auth();

        if amount <= 0 {
            return Err(PolicyError::InvalidAmount);
        }

        let key = DataKey::Policy(agent.clone());
        let mut policy: SpendPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(PolicyError::PolicyNotFound)?;

        if policy.revoked {
            return Err(PolicyError::AgentRevoked);
        }

        if policy.expires_at > 0 && env.ledger().timestamp() > policy.expires_at {
            return Err(PolicyError::PolicyExpired);
        }

        if amount > policy.max_per_request {
            return Err(PolicyError::ExceedsPerRequestCap);
        }

        let next_spent = policy
            .spent
            .checked_add(amount)
            .ok_or(PolicyError::ArithmeticOverflow)?;
        if next_spent > policy.total_budget {
            return Err(PolicyError::ExceedsSessionBudget);
        }

        policy.spent = next_spent;
        policy.tx_count = policy
            .tx_count
            .checked_add(1)
            .ok_or(PolicyError::ArithmeticOverflow)?;

        let remaining = policy
            .total_budget
            .checked_sub(policy.spent)
            .ok_or(PolicyError::ArithmeticOverflow)?;

        env.storage().persistent().set(&key, &policy);
        env.storage().persistent().extend_ttl(
            &key,
            PERSISTENT_BUMP_LEDGER_THRESHOLD,
            PERSISTENT_BUMP_LEDGER_EXTEND,
        );

        env.events().publish(
            (Symbol::new(&env, "spend_auth"), agent, endpoint_tag),
            (amount, remaining, policy.tx_count),
        );

        Ok(remaining)
    }

    /// Read the full SpendPolicy record for an agent.
    pub fn get_policy(env: Env, agent: Address) -> Result<SpendPolicy, PolicyError> {
        let key = DataKey::Policy(agent);
        env.storage()
            .persistent()
            .get(&key)
            .ok_or(PolicyError::PolicyNotFound)
    }

    /// Return the remaining budget in stroops (0 if revoked).
    pub fn get_remaining_budget(env: Env, agent: Address) -> Result<i128, PolicyError> {
        let key = DataKey::Policy(agent);
        let policy: SpendPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(PolicyError::PolicyNotFound)?;

        if policy.revoked {
            return Ok(0);
        }

        Ok(policy.total_budget - policy.spent)
    }

    /// Permanently revoke an agent's spend capability (owner-only).
    pub fn revoke_agent(env: Env, owner: Address, agent: Address) -> Result<(), PolicyError> {
        owner.require_auth();

        let key = DataKey::Policy(agent.clone());
        let mut policy: SpendPolicy = env
            .storage()
            .persistent()
            .get(&key)
            .ok_or(PolicyError::PolicyNotFound)?;

        if policy.owner != owner {
            return Err(PolicyError::Unauthorized);
        }

        policy.revoked = true;
        env.storage().persistent().set(&key, &policy);

        env.events()
            .publish((Symbol::new(&env, "policy_revoked"), agent), owner);

        Ok(())
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;
    use soroban_sdk::Env;

    #[test]
    fn test_policy_lifecycle_and_caps() {
        let env = Env::default();
        env.mock_all_auths();

        let contract_id = env.register(BudgetPolicyContract, ());
        let client = BudgetPolicyContractClient::new(&env, &contract_id);

        let owner = Address::generate(&env);
        let agent = Address::generate(&env);

        // 0.05 XLM per request, 0.10 XLM total budget (1 XLM = 10_000_000 stroops)
        let policy = client.init_policy(&owner, &agent, &500_000, &1_000_000, &0);
        assert_eq!(policy.total_budget, 1_000_000);
        assert_eq!(policy.spent, 0);
        assert!(!policy.revoked);

        // Authorized spend #1: 0.05 XLM
        let rem1 = client.authorize_spend(&agent, &500_000, &Symbol::new(&env, "tech_audit"));
        assert_eq!(rem1, 500_000);
        assert_eq!(client.get_remaining_budget(&agent), 500_000);

        // Exceeds per-request cap -> error
        let over_req =
            client.try_authorize_spend(&agent, &600_000, &Symbol::new(&env, "tech_audit"));
        assert!(over_req.is_err());

        // Authorized spend #2: 0.05 XLM -> hits 0 remaining
        let rem2 = client.authorize_spend(&agent, &500_000, &Symbol::new(&env, "extract_tbl"));
        assert_eq!(rem2, 0);

        // Exceeds cumulative budget -> error
        let over_budget =
            client.try_authorize_spend(&agent, &100_000, &Symbol::new(&env, "ledger_pls"));
        assert!(over_budget.is_err());

        // Revoke agent
        client.revoke_agent(&owner, &agent);
        assert_eq!(client.get_remaining_budget(&agent), 0);
        assert!(client.get_policy(&agent).revoked);
    }
}
